// SYNCED FROM frontend/src/features/dashboard-b/../setup/hooks/useStoreSetup.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isApiError } from "@/lib/api";

import {
  getMyStore,
  getStoreDelivery,
  getStoreDetails,
  getStorePrefill,
  getStoreReference,
  openMyStore,
  saveStoreDelivery,
  saveStoreDetails,
  skipFirstProduct,
  takePagePicture,
  uploadStorePicture,
  type StoreDelivery,
  type StoreDetails,
  type StoreDetailsPatch,
  type StoreReference,
  type StoreSetup,
} from "../api";
import { limitOf } from "../components/steps/rules";
import {
  PAGE_PICTURE_ID,
  PREFILL_POLL_MAX,
  PREFILL_POLL_MS,
  prefillPlan,
  splitPatch,
  type PrefillPatch,
  type PrefillState,
} from "../prefill";
import type { DeliveryDraft, DetailsDraft, FieldErrors } from "../types";

/** Quiet time after the last keystroke before the details are saved. */
const SAVE_DELAY_MS = 700;

export function draftOf(details: StoreDetails | null): DetailsDraft {
  return {
    name: details?.name ?? "",
    tagline: details?.tagline ?? "",
    description: details?.description ?? "",
    store_type: details?.store_type ?? null,
    categories: details?.categories ?? [],
    hashtags: details?.hashtags ?? [],
    has_shop: details?.has_shop ?? null,
    shop_address: details?.shop_address ?? "",
    shop_governorate: details?.shop_governorate ?? null,
    shop_hours: details?.shop_hours ?? null,
    maps_url: details?.maps_url ?? "",
    logo: details?.logo ?? null,
    tint: details?.tint ?? null,
    return_policy: details?.return_policy ?? null,
    return_policy_text: details?.return_policy_text ?? "",
  };
}

export function deliveryDraftOf(delivery: StoreDelivery | null): DeliveryDraft {
  return {
    ships_from: delivery?.ships_from ?? null,
    modes: delivery?.modes ?? [],
    fee_plan: delivery?.fee_plan ?? null,
    flat_fee: delivery?.flat_fee ?? null,
    south_fee: delivery?.south_fee ?? null,
    default_delay_days: delivery?.default_delay_days ?? null,
    zones: delivery?.zones ?? [],
    parcel_supplements: delivery?.parcel_supplements ?? {},
  };
}

/**
 * The fields of a draft that differ from the last saved details, as a PATCH body (empty text =
 * `null`: cleared). A new logo is saved through `logo_media_id` by `importLogo`; a removed one
 * goes here as `logo_media_id: null`.
 */
export function patchOf(draft: DetailsDraft, saved: DetailsDraft): StoreDetailsPatch {
  const patch: Record<string, unknown> = {};
  const keys = Object.keys(draft) as (keyof DetailsDraft)[];
  for (const key of keys) {
    if (key === "logo") {
      // a new logo is saved by `importLogo` (its media id); "Retirer" clears it here
      if (draft.logo === null && saved.logo !== null) patch.logo_media_id = null;
      continue;
    }
    const now = draft[key];
    if (JSON.stringify(now) === JSON.stringify(saved[key])) continue;
    patch[key] = typeof now === "string" && now.trim() === "" ? null : now;
  }
  return patch as StoreDetailsPatch;
}

export type SetupLoad =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | {
      status: "ready";
      store: StoreSetup;
      reference: StoreReference;
    };

export interface UseStoreSetup {
  load: SetupLoad;
  details: DetailsDraft;
  delivery: DeliveryDraft;
  saving: "idle" | "saving" | "saved" | "error";
  errors: FieldErrors;
  refresh: () => Promise<StoreSetup>;
  changeDetails: (patch: Partial<DetailsDraft>) => void;
  changeDelivery: (next: DeliveryDraft) => void;
  importLogo: (file: File) => Promise<void>;
  skipProduct: () => Promise<void>;
  openStore: () => Promise<StoreSetup>;
  retry: () => void;
  /** "Remplir depuis ma page" (STO-8): where the button stands. */
  prefill: PrefillState;
  /** Reads the page's proposal and fills the form with it, held apart: nothing is saved. */
  fillFromPage: () => Promise<void>;
  /** "Enregistrer": the filled values join the details and are saved (the page's picture too). */
  keepPrefill: () => Promise<void>;
  /** "Annuler": the filled values go, the form is as before. */
  undoPrefill: () => void;
}

/**
 * The server's refusal per field: `{error: {code, field}}` (a business rule: a phone number in
 * the tagline, an unknown code) or `invalid_input` with one entry per field (`loc` ends with it).
 * Anything without a field lands on `_`.
 */
export function fieldErrorsOf(error: unknown): FieldErrors {
  if (!isApiError(error)) return { _: "network_error" };
  if (error.fields.length > 0) {
    const out: FieldErrors = {};
    for (const entry of error.fields) {
      const loc = entry.loc;
      const field = loc.length > 0 ? String(loc[loc.length - 1]) : "_";
      out[field] = error.code;
    }
    return out;
  }
  const field = typeof error.details.field === "string" ? error.details.field : "_";
  return { [field]: error.code };
}

/**
 * The new-store page's data: where the store stands, the lists, the details and the delivery
 * as drafts. Details save themselves a moment after the last change (one PATCH with what
 * changed); the delivery saves on every change (one PUT, the whole set-up); one save at a time per
 * form, with the latest values; after a save the set-up state (`GET /me/store`) is read again so
 * the steps' "fait" follow (only the newest answer is shown).
 *
 * "Remplir depuis ma page" (STO-8) fills the form with the page's proposal held apart (`held`):
 * the form shows it, the quiet save leaves it out, a change to one of its fields stays with it;
 * "Enregistrer" moves it into the details and saves, "Annuler" drops it, and the store does not
 * open on top of it.
 */
export function useStoreSetup(): UseStoreSetup {
  const [load, setLoad] = useState<SetupLoad>({ status: "loading" });
  const [draft, setDetails] = useState<DetailsDraft>(() => draftOf(null));
  const [held, setHeld] = useState<PrefillPatch>({});
  const [prefill, setPrefill] = useState<PrefillState>({ status: "idle" });
  /** The proposal held apart from the draft (read by the callbacks, outside render). */
  const heldRef = useRef<PrefillPatch>({});
  const prefillRef = useRef<PrefillState>({ status: "idle" });
  /** The store lists, for the proposal's codes and limits. */
  const referenceRef = useRef<StoreReference | null>(null);
  /** Only the newest proposal is shown; a poll while the page is read. */
  const prefillSeq = useRef(0);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [delivery, setDelivery] = useState<DeliveryDraft>(() => deliveryDraftOf(null));
  // Each form has its own state: a saved delivery must not hide a refused tagline.
  const [detailsSaving, setDetailsSaving] = useState<SaveState>("idle");
  const [deliverySaving, setDeliverySaving] = useState<SaveState>("idle");
  const [detailsErrors, setDetailsErrors] = useState<FieldErrors>({});
  const [deliveryErrors, setDeliveryErrors] = useState<FieldErrors>({});
  const [attempt, setAttempt] = useState(0);
  const saved = useRef<DetailsDraft>(draftOf(null));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The draft as last changed (read by the delayed save, outside render). */
  const latest = useRef<DetailsDraft>(draftOf(null));
  /** The delivery as last changed: what the next PUT sends. */
  const deliveryLatest = useRef<DeliveryDraft>(deliveryDraftOf(null));
  // One save at a time per form, always with the latest values: a change made while a save is
  // on its way is sent right after it (answers can't arrive out of order and undo a newer
  // change). `…Run` is the save on its way (true = saved), awaited by "Lever le rideau".
  const detailsRun = useRef<Promise<boolean> | null>(null);
  const detailsAgain = useRef(false);
  const deliveryRun = useRef<Promise<boolean> | null>(null);
  const deliveryAgain = useRef(false);
  /** The last delivery save was refused: what is on screen is not saved. */
  const deliveryFailed = useRef(false);
  /** Only the newest `GET /me/store` answer is shown. */
  const refreshSeq = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      try {
        const [store, reference] = await Promise.all([
          getMyStore(signal),
          getStoreReference(signal),
        ]);
        if (store.kind !== null) {
          const [d, l] = await Promise.all([getStoreDetails(signal), getStoreDelivery(signal)]);
          saved.current = draftOf(d);
          latest.current = draftOf(d);
          setDetails(latest.current);
          deliveryLatest.current = deliveryDraftOf(l);
          setDelivery(deliveryLatest.current);
        }
        referenceRef.current = reference;
        setLoad({ status: "ready", store, reference });
      } catch (error) {
        if (!signal.aborted) setLoad({ status: "error", error });
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  const refresh = useCallback(async () => {
    const seq = ++refreshSeq.current;
    const store = await getMyStore();
    if (seq === refreshSeq.current) {
      setLoad((current) => (current.status === "ready" ? { ...current, store } : current));
    }
    return store;
  }, []);

  /** Read the set-up state again after a save (a failed read keeps the last one). */
  const refreshQuietly = useCallback(() => {
    void refresh().catch(() => undefined);
  }, [refresh]);

  const flushDetails = useCallback((): Promise<boolean> => {
    if (detailsRun.current) {
      detailsAgain.current = true;
      return detailsRun.current;
    }
    const run = (async () => {
      let ok = true;
      let sent = false;
      try {
        do {
          detailsAgain.current = false;
          const patch = patchOf(latest.current, saved.current);
          if (Object.keys(patch).length === 0) continue;
          sent = true;
          setDetailsSaving("saving");
          const out = await saveStoreDetails(patch);
          saved.current = { ...draftOf(out), logo: out.logo };
        } while (detailsAgain.current);
        setDetailsErrors({});
        if (sent) setDetailsSaving("saved");
      } catch (error) {
        ok = false;
        setDetailsErrors(fieldErrorsOf(error));
        setDetailsSaving("error");
      } finally {
        detailsRun.current = null; // a change from now on starts a new save
      }
      if (ok && sent) refreshQuietly();
      return ok;
    })();
    detailsRun.current = run;
    return run;
  }, [refreshQuietly]);

  /** The proposal held apart, the form and the ref together. */
  const hold = useCallback((next: PrefillPatch) => {
    heldRef.current = next;
    setHeld(next);
  }, []);

  const showPrefill = useCallback((next: PrefillState) => {
    prefillRef.current = next;
    setPrefill(next);
  }, []);

  const changeDetails = useCallback(
    (patch: Partial<DetailsDraft>) => {
      // A change to a field the proposal fills stays with the proposal (saved with it).
      const split = splitPatch(patch, heldRef.current);
      if (Object.keys(split.held).length > 0) hold({ ...heldRef.current, ...split.held });
      if (Object.keys(split.rest).length === 0) return;
      latest.current = { ...latest.current, ...split.rest };
      setDetails(latest.current);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void flushDetails();
      }, SAVE_DELAY_MS);
    },
    [flushDetails, hold],
  );

  // Leaving the page with a change still waiting for its delay: send it now.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        void flushDetails();
      }
    },
    [flushDetails],
  );

  const flushDelivery = useCallback((): Promise<boolean> => {
    if (deliveryRun.current) {
      deliveryAgain.current = true;
      return deliveryRun.current;
    }
    const run = (async () => {
      let ok = true;
      setDeliverySaving("saving");
      try {
        do {
          deliveryAgain.current = false;
          const out = await saveStoreDelivery(deliveryLatest.current);
          // a newer change is waiting: keep it on screen, the next PUT sends it
          if (!deliveryAgain.current) {
            deliveryLatest.current = deliveryDraftOf(out);
            setDelivery(deliveryLatest.current);
          }
        } while (deliveryAgain.current);
        deliveryFailed.current = false;
        setDeliveryErrors({});
        setDeliverySaving("saved");
      } catch (error) {
        ok = false;
        deliveryFailed.current = true;
        setDeliveryErrors(fieldErrorsOf(error));
        setDeliverySaving("error");
      } finally {
        deliveryRun.current = null; // a change from now on starts a new save
      }
      if (ok) refreshQuietly();
      return ok;
    })();
    deliveryRun.current = run;
    return run;
  }, [refreshQuietly]);

  const changeDelivery = useCallback(
    (next: DeliveryDraft) => {
      deliveryLatest.current = next;
      setDelivery(next);
      void flushDelivery();
    },
    [flushDelivery],
  );

  const importLogo = useCallback(
    async (file: File) => {
      const picture = await uploadStorePicture(file);
      const out = await saveStoreDetails({ logo_media_id: picture.id });
      saved.current = { ...saved.current, logo: out.logo };
      latest.current = { ...latest.current, logo: out.logo };
      setDetails(latest.current);
      if ("logo" in heldRef.current) {
        // the store's own logo wins over the page's picture
        const { logo: _picture, ...rest } = heldRef.current;
        hold(rest);
      }
    },
    [hold],
  );

  const skipProduct = useCallback(async () => {
    const store = await skipFirstProduct();
    setLoad((current) => (current.status === "ready" ? { ...current, store } : current));
  }, []);

  const openStore = useCallback(async () => {
    // The page's proposal is not checked yet: the store would open without it, or with it unread.
    if (Object.keys(heldRef.current).length > 0) throw new UnsavedChangesError();
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const [detailsOk, deliveryOk] = await Promise.all([
      flushDetails(),
      deliveryRun.current ?? Promise.resolve(!deliveryFailed.current),
    ]);
    // Never open on top of a change the server refused: it would open with the old values.
    if (!detailsOk || !deliveryOk) throw new UnsavedChangesError();
    const store = await openMyStore();
    setLoad((current) => (current.status === "ready" ? { ...current, store } : current));
    return store;
  }, [flushDetails]);

  const retry = useCallback(() => {
    setLoad({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  /* ---------- "Remplir depuis ma page" ---------- */

  const stopPolling = useCallback(() => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    pollTimer.current = null;
  }, []);

  /** Resolves after `ms` unless the poll is stopped (then never: the caller's turn is over). */
  const pause = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        pollTimer.current = setTimeout(resolve, ms);
      }),
    [],
  );

  const fillFromPage = useCallback(async (): Promise<void> => {
    const seq = ++prefillSeq.current;
    stopPolling();
    showPrefill({ status: "loading" });
    for (let polls = 0; ; polls += 1) {
      let proposal;
      try {
        proposal = await getStorePrefill();
      } catch (error) {
        if (seq === prefillSeq.current) {
          showPrefill({ status: "error", code: isApiError(error) ? error.code : "network" });
        }
        return;
      }
      if (seq !== prefillSeq.current) return;
      if (proposal.state === "reading") {
        // the page is being read: ask again in a moment (about a minute), never wait on it
        showPrefill({ status: "reading" });
        if (polls >= PREFILL_POLL_MAX) return;
        await pause(PREFILL_POLL_MS);
        if (seq !== prefillSeq.current) return;
        continue;
      }
      if (proposal.state === "unavailable") {
        showPrefill({ status: "unavailable", lastResult: proposal.last_result });
        return;
      }
      const reference = referenceRef.current;
      if (!reference) return;
      // a new proposal replaces the one held (it starts from the saved draft)
      const plan = prefillPlan(
        proposal,
        latest.current,
        reference,
        limitOf(reference, "hashtags_max"),
      );
      hold(plan.patch);
      showPrefill(
        plan.fields.length > 0
          ? { status: "proposed", proposal, fields: plan.fields, keeping: false }
          : { status: "empty", proposal },
      );
      return;
    }
  }, [hold, pause, showPrefill, stopPolling]);

  const keepPrefill = useCallback(async () => {
    const current = prefillRef.current;
    if (current.status !== "proposed" || current.keeping) return;
    showPrefill({ ...current, keeping: true });
    const { logo, ...values } = heldRef.current;
    let picture: DetailsDraft["logo"] | undefined;
    if (logo?.id === PAGE_PICTURE_ID) {
      try {
        const media = await takePagePicture();
        const out = await saveStoreDetails({ logo_media_id: media.id });
        saved.current = { ...saved.current, logo: out.logo };
        picture = out.logo;
      } catch {
        picture = undefined; // the picture could not be taken: the rest is still saved
      }
    }
    latest.current = { ...latest.current, ...values, ...(picture ? { logo: picture } : {}) };
    setDetails(latest.current);
    hold({});
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const ok = await flushDetails();
    showPrefill(
      ok
        ? { status: "kept", proposal: current.proposal, fields: current.fields }
        : { status: "error", code: "not_saved" },
    );
  }, [flushDetails, hold, showPrefill]);

  const undoPrefill = useCallback(() => {
    prefillSeq.current += 1;
    stopPolling();
    hold({});
    showPrefill({ status: "idle" });
  }, [hold, showPrefill, stopPolling]);

  // Leaving the page: no poll survives it (a proposal not saved is dropped with the page).
  useEffect(
    () => () => {
      prefillSeq.current += 1;
      stopPolling();
    },
    [stopPolling],
  );

  /** What the form shows: the draft with the proposal held apart on top. */
  const details = useMemo(() => ({ ...draft, ...held }), [draft, held]);

  return {
    load,
    details,
    delivery,
    saving: combined(detailsSaving, deliverySaving),
    errors: { ...detailsErrors, ...deliveryErrors },
    refresh,
    changeDetails,
    changeDelivery,
    importLogo,
    skipProduct,
    openStore,
    retry,
    prefill,
    fillFromPage,
    keepPrefill,
    undoPrefill,
  };
}

type SaveState = "idle" | "saving" | "saved" | "error";

/** One status for the card: saving wins, then a refusal, then saved. */
function combined(a: SaveState, b: SaveState): SaveState {
  for (const state of ["saving", "error", "saved"] as const) {
    if (a === state || b === state) return state;
  }
  return "idle";
}

/** "Lever le rideau" while a change is refused (shown under its field): nothing opens. */
export class UnsavedChangesError extends Error {
  constructor() {
    super("a change was refused: fix it before opening");
    this.name = "UnsavedChangesError";
  }
}
