/**
 * What the verification sheet does (the website's `useWindowFlow`, on the phone): every button
 * calls the real API, then `refresh()` reads `GET /me/store` again and the new state comes back
 * through the props. The hook keeps only what the server cannot know: the action running now,
 * its error, the picked screenshot (from the phone's photos), the typed e-mail code, the short
 * "Copié ✓" / "renvoyé ✓" flashes, the place picked for the code. While the server reads the page
 * (`checking`) it asks again every 3 s (api map 6.1). Copy goes through expo-clipboard.
 */
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import {
  pickFiles,
  toApiError,
  toUploadSource,
  useReference,
  type ApiError,
  type PickedAsset,
  type UploadSource,
} from "@/lib/api";
import { fileMime } from "@/lib/api/uploads";

import { errorLineOf } from "../logic";
import {
  checkOwnership,
  importOwnershipScreenshot,
  resendEmail,
  startOwnership,
  type StoreSetup,
} from "../web/api";
import { verifyEmailCode } from "../web/components/window/api";
import {
  CHECK_POLL_MS,
  CODE_LENGTH,
  FLASH_MS,
  SHOT_DEFAULT_MAX_MB,
  SHOT_MIMES,
  type ErrorLine,
  type PlaceId,
} from "../web/components/window/data";
import { viewOf, type WindowLocal, type WindowView } from "../web/components/window/view";

export type WindowAction = "check" | "shot" | "code" | "resend" | "renew";

export interface WindowError {
  action: WindowAction | "pick";
  line: ErrorLine | "rate_limited";
  /** `rate_limited`: when the action may run again (ms epoch), null = "plus tard". */
  retryUntil: number | null;
  /** When the error came (the countdown never counts from an older clock). */
  at: number;
}

export interface PickedShot {
  asset: PickedAsset;
  file: UploadSource;
  name: string;
  size: number;
  /** The phone's own file, for the small picture. */
  uri: string;
}

export interface VerifyFlow {
  view: WindowView;
  busy: WindowAction | null;
  error: WindowError | null;
  place: PlaceId;
  setPlace: (place: PlaceId) => void;
  copied: boolean;
  resent: boolean;
  shot: PickedShot | null;
  /** 0..1 while the screenshot goes up. */
  progress: number;
  /** Largest screenshot, in Mo (reference `evidence_max_image_mb`, else the drawing's 10). */
  maxMb: number;
  code: string;
  setCode: (code: string) => void;
  lastCode: string | null;
  check: () => Promise<void>;
  pickShot: () => Promise<void>;
  dropShot: () => void;
  sendShot: () => Promise<void>;
  confirmCode: (code?: string) => Promise<void>;
  resend: () => Promise<void>;
  renew: () => Promise<void>;
  copy: () => Promise<void>;
}

function buzz(kind: "success" | "error") {
  if (Platform.OS === "web") return;
  void Haptics.notificationAsync(
    kind === "success"
      ? Haptics.NotificationFeedbackType.Success
      : Haptics.NotificationFeedbackType.Error,
  );
}

export function useVerifyFlow(store: StoreSetup, refresh: () => Promise<StoreSetup>): VerifyFlow {
  const [busy, setBusy] = useState<WindowAction | null>(null);
  const [error, setError] = useState<WindowError | null>(null);
  const [local, setLocal] = useState<WindowLocal>({ checking: false, taken: false });
  const [place, setPlace] = useState<PlaceId>("bio");
  const [copied, setCopied] = useState(false);
  const [resent, setResent] = useState(false);
  const [shot, setShot] = useState<PickedShot | null>(null);
  const [progress, setProgress] = useState(0);
  const [code, setCodeState] = useState("");
  const reference = useReference();

  const verification = store.verification;
  const challengeId = verification.challenge_id;
  const view = viewOf(store, local);

  // The last code seen: a verified store's answer has `code: null`.
  const [lastCode, setLastCode] = useState<string | null>(verification.code);
  if (verification.code && verification.code !== lastCode) setLastCode(verification.code);

  const maxMb = reference.data?.limits?.evidence_max_image_mb ?? SHOT_DEFAULT_MAX_MB;

  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  });

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const flash = useCallback((set: (on: boolean) => void) => {
    set(true);
    timers.current.push(setTimeout(() => set(false), FLASH_MS));
  }, []);

  /* ---- while the page is read: ask again until the answer is there ---- */
  const polling = verification.state === "checking";
  useEffect(() => {
    if (!polling) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(async () => {
        try {
          await refreshRef.current();
        } catch {
          // asked again at the next tick
        }
        if (alive) next();
      }, CHECK_POLL_MS);
    };
    next();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [polling]);

  // Verified while the sheet is open (the code was found, the e-mail confirmed): a success buzz.
  const wasDone = useRef(view === "done");
  useEffect(() => {
    if (view === "done" && !wasDone.current) buzz("success");
    wasDone.current = view === "done";
  }, [view]);

  /** One action at a time; a failure becomes a line (unless `onError` says it is not one). */
  const running = useRef<WindowAction | null>(null);
  const run = useCallback(
    async (
      action: WindowAction,
      task: () => Promise<void>,
      onError?: (e: ApiError) => boolean | void,
    ) => {
      if (running.current) return;
      running.current = action;
      setBusy(action);
      setError(null);
      try {
        await task();
      } catch (raw) {
        const e = toApiError(raw);
        if (onError?.(e) === true) return;
        buzz("error");
        const retryAfter = e.retryAfterSeconds;
        setError({
          action,
          line: errorLineOf(e.code),
          retryUntil:
            e.code === "rate_limited" && retryAfter ? Date.now() + retryAfter * 1000 : null,
          at: Date.now(),
        });
      } finally {
        running.current = null;
        setBusy(null);
      }
    },
    [],
  );

  const resync = useCallback(async () => {
    try {
      await refreshRef.current();
    } catch {
      // the error line already says what happened
    }
  }, []);

  const check = useCallback(async () => {
    if (!challengeId || running.current) return;
    setLocal((l) => ({ ...l, checking: true }));
    await run(
      "check",
      async () => {
        await checkOwnership(challengeId);
        await refreshRef.current();
      },
      (e) => {
        if (e.code === "challenge_expired" || e.code === "challenge_closed") void resync();
      },
    );
    setLocal((l) => ({ ...l, checking: false }));
  }, [challengeId, run, resync]);

  const dropShot = useCallback(() => {
    setShot(null);
    setProgress(0);
  }, []);

  const pickShot = useCallback(async () => {
    let asset: PickedAsset | undefined;
    try {
      [asset] = await pickFiles();
    } catch {
      asset = undefined;
    }
    if (!asset) return;
    let file: UploadSource;
    try {
      file = await toUploadSource(asset);
    } catch {
      setError({ action: "pick", line: "upload_failed", retryUntil: null, at: Date.now() });
      return;
    }
    const mime = fileMime(file);
    const tooBig = file.size > maxMb * 1024 * 1024;
    if (!SHOT_MIMES.includes(mime) || tooBig) {
      setError({
        action: "pick",
        line: tooBig && SHOT_MIMES.includes(mime) ? "file_too_large" : "invalid_file_type",
        retryUntil: null,
        at: Date.now(),
      });
      return;
    }
    setError(null);
    setShot({
      asset,
      file,
      name: file.name ?? asset.fileName ?? "capture",
      size: file.size,
      uri: asset.uri,
    });
  }, [maxMb]);

  const sendShot = useCallback(async () => {
    if (!challengeId || !shot) return;
    setProgress(0);
    await run(
      "shot",
      async () => {
        await importOwnershipScreenshot(challengeId, shot.file as unknown as File, (p) =>
          setProgress(p.ratio),
        );
        dropShot();
        await refreshRef.current();
      },
      (e) => {
        if (e.code === "challenge_expired" || e.code === "challenge_closed") void resync();
      },
    );
  }, [challengeId, shot, run, dropShot, resync]);

  const confirmCode = useCallback(
    async (typed?: string) => {
      const value = typed ?? code;
      if (value.length !== CODE_LENGTH) return;
      await run(
        "code",
        async () => {
          await verifyEmailCode(value);
          await refreshRef.current();
        },
        (e) => {
          if (e.code === "email_code_invalid") setCodeState("");
          if (e.code !== "email_already_verified") return false;
          void resync();
          return true;
        },
      );
    },
    [code, run, resync],
  );

  const setCode = useCallback(
    (next: string) => {
      setCodeState(next);
      if (error?.action === "code" && error.line !== "rate_limited") setError(null);
    },
    [error],
  );

  const resend = useCallback(async () => {
    await run(
      "resend",
      async () => {
        await resendEmail();
        flash(setResent);
      },
      (e) => {
        if (e.code !== "email_already_verified") return false;
        void resync();
        return true;
      },
    );
  }, [run, flash, resync]);

  const renew = useCallback(async () => {
    const url = store.profile?.url;
    if (!url) return;
    await run(
      "renew",
      async () => {
        await startOwnership(url);
        await refreshRef.current();
      },
      (e) => {
        if (e.code === "store_already_verified") setLocal((l) => ({ ...l, taken: true }));
      },
    );
  }, [store.profile?.url, run]);

  const copy = useCallback(async () => {
    const value = verification.code;
    if (!value) return;
    try {
      await Clipboard.setStringAsync(value);
      if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      flash(setCopied);
    } catch {
      // no clipboard: the code stays on screen to copy by hand
    }
  }, [verification.code, flash]);

  return {
    view,
    busy,
    // `store_already_verified` is shown as a screen, never as a line.
    error: local.taken && error?.action === "renew" ? null : error,
    place,
    setPlace,
    copied,
    resent,
    shot,
    progress,
    maxMb,
    code,
    setCode,
    lastCode,
    check,
    pickShot,
    dropShot,
    sendShot,
    confirmCode,
    resend,
    renew,
    copy,
  };
}
