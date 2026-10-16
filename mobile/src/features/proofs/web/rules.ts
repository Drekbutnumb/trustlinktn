// SYNCED FROM frontend/src/features/proofs/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The locker's pure rules (tested in `__tests__/rules.test.ts`; the phone app syncs this file):
 * which container the recorder writes, its clock, the recorder's steps, what a recording's server
 * times say (the mirror of `backend/app/services/proofs/rules.py`), how a purchase is named and how
 * the picker orders the kept files. The server decides for real; these only guide.
 */

import { RECORDER_CODECS } from "./data";

/** "video/webm;codecs=vp9,opus" -> "video/webm". */
export function baseMime(mime: string): string {
  return mime.split(";", 1)[0].trim().toLowerCase();
}

/**
 * The first container of the server's list (`recording_mimes`) the device can record, with its
 * best codec; null when none (the recorder then says the browser can't film).
 */
export function pickRecorderMime(
  allowed: readonly string[],
  canRecord: (mime: string) => boolean,
): string | null {
  for (const type of allowed) {
    const variants = RECORDER_CODECS[baseMime(type)] ?? [type];
    const found = variants.find((m) => {
      try {
        return canRecord(m);
      } catch {
        return false;
      }
    });
    if (found) return found;
  }
  return null;
}

/** Whole seconds left before the recorder stops by itself (never below 0). */
export function secondsLeft(startedMs: number, nowMs: number, maxSeconds: number): number {
  return Math.max(0, Math.ceil(maxSeconds - (nowMs - startedMs) / 1000));
}

/** 42 -> "0:42", 125 -> "2:05" (a recording is never an hour long). */
export function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Seconds between the server's start and end of a recording. */
export function windowSeconds(startedIso: string, stoppedIso: string): number {
  return Math.max(0, (Date.parse(stoppedIso) - Date.parse(startedIso)) / 1000);
}

/**
 * Is the video no longer than the time the camera could have been on (the server's window plus
 * the slack)? null while its length is unknown. Mirror of the backend's `fits_window`.
 */
export function fitsWindow(
  durationSeconds: number | null | undefined,
  startedIso: string,
  stoppedIso: string,
  graceSeconds: number,
): boolean | null {
  if (durationSeconds == null || durationSeconds < 0) return null;
  return durationSeconds <= windowSeconds(startedIso, stoppedIso) + graceSeconds;
}

/** "3f9a1c2b…d41e": the start and the end of a SHA-256, enough to compare it by eye. */
export function shortHash(hex: string | null | undefined, ends = 8): string {
  if (!hex) return "";
  return hex.length <= ends * 2 ? hex : `${hex.slice(0, ends)}…${hex.slice(-4)}`;
}

/* ---- the recorder's steps ---- */

export type RecorderPhase =
  | "idle" // nothing asked yet
  | "camera" // asking for the camera
  | "ready" // the camera shows; "Commencer"
  | "opening" // the server opens the session
  | "recording" // filming, the clock runs
  | "sending" // the video goes up
  | "done" // kept, with the server's times
  | "error";

export type RecorderEvent =
  | { type: "ask" }
  | { type: "camera_ok" }
  | { type: "start" }
  | { type: "opened" }
  | { type: "stop" }
  | { type: "sent" }
  | { type: "fail"; reason: string }
  | { type: "again" };

export interface RecorderState {
  phase: RecorderPhase;
  /** Why it failed: an error code (`camera_denied`, `no_recorder`, an API code). */
  reason: string | null;
}

export const RECORDER_START: RecorderState = { phase: "idle", reason: null };

/** One step of the recorder; an event that does not fit the step changes nothing. */
export function recorderStep(state: RecorderState, event: RecorderEvent): RecorderState {
  const to = (phase: RecorderPhase): RecorderState => ({ phase, reason: null });
  switch (event.type) {
    case "ask":
      return state.phase === "idle" || state.phase === "error" ? to("camera") : state;
    case "camera_ok":
      return state.phase === "camera" ? to("ready") : state;
    case "start":
      return state.phase === "ready" ? to("opening") : state;
    case "opened":
      return state.phase === "opening" ? to("recording") : state;
    case "stop":
      return state.phase === "recording" ? to("sending") : state;
    case "sent":
      return state.phase === "sending" ? to("done") : state;
    case "fail":
      return state.phase === "done" ? state : { phase: "error", reason: event.reason };
    case "again":
      return state.phase === "done" || state.phase === "error" ? to("camera") : state;
  }
}

/** Steps during which closing the window would lose a recording. */
export function busyRecording(phase: RecorderPhase): boolean {
  return phase === "opening" || phase === "recording" || phase === "sending";
}

/* ---- purchases ---- */

export interface PurchaseLike {
  order: { reference: string } | null;
  store: { name: string } | null;
  store_url: string | null;
  label: string | null;
}

/** How a purchase is named: its label, else its store, else its order's reference. */
export function purchaseName(p: PurchaseLike): string {
  return p.label || p.store?.name || p.store_url || p.order?.reference || "";
}

/** Can one more file be kept (the purchase's limit)? */
export function hasRoom(p: { files: readonly unknown[]; files_max: number }): boolean {
  return p.files.length < p.files_max;
}

/** A store films its packing only while the order is packed (`packing_order_states`). */
export function packingAllowed(status: string, states: readonly string[]): boolean {
  return states.includes(status);
}

export interface PickLike {
  purchase: { id: string; order: { id: string } | null };
}

/**
 * The picker's groups: the purchases in the server's order (newest first), the files of the order
 * the claim is about first.
 */
export function pickerGroups<T extends PickLike>(
  files: readonly T[],
  orderId?: string | null,
): { purchaseId: string; files: T[] }[] {
  const groups: { purchaseId: string; files: T[] }[] = [];
  for (const f of files) {
    const g = groups.find((x) => x.purchaseId === f.purchase.id);
    if (g) g.files.push(f);
    else groups.push({ purchaseId: f.purchase.id, files: [f] });
  }
  if (!orderId) return groups;
  const first = groups.filter((g) => g.files[0]?.purchase.order?.id === orderId);
  return [...first, ...groups.filter((g) => !first.includes(g))];
}

/** Toggles one id in a picked list, at most `max` picked. */
export function togglePick(picked: readonly string[], id: string, max: number): string[] {
  if (picked.includes(id)) return picked.filter((x) => x !== id);
  return picked.length >= max ? [...picked] : [...picked, id];
}
