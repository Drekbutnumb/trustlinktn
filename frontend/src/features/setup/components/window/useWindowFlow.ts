"use client";

/**
 * What the verification window does: every button calls the real API, then `refresh()` asks the
 * page for `GET /me/store` again and the new state comes back through the props. The hook keeps
 * only what the server cannot know: the action running now, its error, the picked screenshot,
 * the typed e-mail code, the short "Copié ✓" / "renvoyé ✓" flashes, the place picked for the code.
 * While the server reads the page (`checking`) it asks again every 3 s (api map 6.1).
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { toApiError, useReference, type ApiError } from "@/lib/api";
import { fileMime } from "@/lib/api/uploads";

import { verifyEmailCode } from "./api";
import {
  CHECK_POLL_MS,
  CODE_LENGTH,
  ERROR_LINES,
  FLASH_MS,
  SHOT_DEFAULT_MAX_MB,
  SHOT_MIMES,
  type ErrorLine,
  type PlaceId,
} from "./data";
import { viewOf, type WindowLocal, type WindowView } from "./view";
import {
  checkOwnership,
  importOwnershipScreenshot,
  resendEmail,
  startOwnership,
  type StoreSetup,
} from "../../api";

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
  file: File;
  /** An object URL of the file, for the small picture. */
  url: string;
}

export interface WindowFlow {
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
  /** The last code shown (a verified store's state no longer carries it). */
  lastCode: string | null;
  check: () => Promise<void>;
  pickShot: (file: File) => void;
  dropShot: () => void;
  sendShot: () => Promise<void>;
  confirmCode: (code?: string) => Promise<void>;
  resend: () => Promise<void>;
  renew: () => Promise<void>;
  copy: () => Promise<void>;
}

function lineOf(error: ApiError): ErrorLine | "rate_limited" {
  if (error.code === "rate_limited") return "rate_limited";
  const lines: Record<string, ErrorLine> = ERROR_LINES;
  return lines[error.code] ?? "generic";
}

export function useWindowFlow(store: StoreSetup, refresh: () => Promise<StoreSetup>): WindowFlow {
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

  // The last code seen: a verified store's answer has `code: null`, the seal still shows it.
  const [lastCode, setLastCode] = useState<string | null>(verification.code);
  if (verification.code && verification.code !== lastCode) setLastCode(verification.code);

  const maxMb = reference.data?.limits?.evidence_max_image_mb ?? SHOT_DEFAULT_MAX_MB;

  // Latest refresh for the timers (the page may hand a new function on each render).
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  });

  // Flash timers and the picked file's object URL are released when the window closes.
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const shotUrl = useRef<string | null>(null);
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      if (shotUrl.current) URL.revokeObjectURL(shotUrl.current);
    },
    [],
  );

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
          // A missed answer is asked again at the next tick.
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

  /**
   * Runs one action at a time (a second press, or the sixth digit plus "Confirmer", is ignored):
   * clears the old error, keeps `busy`, turns a failure into a line (unless `onError` answers
   * true: the failure is not one, e.g. an e-mail confirmed meanwhile).
   */
  const running = useRef<WindowAction | null>(null);
  // the action under way, so another one waits for it instead of being lost
  const current = useRef<Promise<void> | null>(null);
  const run = useCallback(
    async (
      action: WindowAction,
      task: () => Promise<void>,
      onError?: (e: ApiError) => boolean | void,
    ) => {
      // the same action twice (a double click) runs once; another action waits for the one under
      // way (the six digits typed while "Renvoyer" still answers are confirmed after it, never lost)
      if (running.current === action) return;
      while (current.current) await current.current.catch(() => undefined);
      running.current = action;
      setBusy(action);
      setError(null);
      let done!: () => void;
      current.current = new Promise<void>((resolve) => {
        done = resolve;
      });
      try {
        await task();
      } catch (raw) {
        const e = toApiError(raw);
        if (onError?.(e) === true) return;
        const retryAfter = e.retryAfterSeconds;
        setError({
          action,
          line: lineOf(e),
          retryUntil:
            e.code === "rate_limited" && retryAfter ? Date.now() + retryAfter * 1000 : null,
          at: Date.now(),
        });
      } finally {
        running.current = null;
        current.current = null;
        done();
        setBusy(null);
      }
    },
    [],
  );

  /** The server moved on (expired, already with a moderator, already verified): show it. */
  const resync = useCallback(async () => {
    try {
      await refreshRef.current();
    } catch {
      // The error line already says what happened.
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
    if (shotUrl.current) URL.revokeObjectURL(shotUrl.current);
    shotUrl.current = null;
    setShot(null);
    setProgress(0);
  }, []);

  const pickShot = useCallback(
    (file: File) => {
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
      if (shotUrl.current) URL.revokeObjectURL(shotUrl.current);
      const url = URL.createObjectURL(file);
      shotUrl.current = url;
      setError(null);
      setShot({ file, url });
    },
    [maxMb],
  );

  const sendShot = useCallback(async () => {
    if (!challengeId || !shot) return;
    setProgress(0);
    await run(
      "shot",
      async () => {
        await importOwnershipScreenshot(challengeId, shot.file, (p) => setProgress(p.ratio));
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
    if (!value || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      flash(setCopied);
    } catch {
      // No clipboard (an insecure origin): the code stays on screen to copy by hand.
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
