import { RECORDER_CODECS } from "./data";

export function baseMime(mime: string): string {
  return mime.split(";", 1)[0].trim().toLowerCase();
}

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

export function secondsLeft(startedMs: number, nowMs: number, maxSeconds: number): number {
  return Math.max(0, Math.ceil(maxSeconds - (nowMs - startedMs) / 1000));
}

export function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function windowSeconds(startedIso: string, stoppedIso: string): number {
  return Math.max(0, (Date.parse(stoppedIso) - Date.parse(startedIso)) / 1000);
}

export function fitsWindow(
  durationSeconds: number | null | undefined,
  startedIso: string,
  stoppedIso: string,
  graceSeconds: number,
): boolean | null {
  if (durationSeconds == null || durationSeconds < 0) return null;
  return durationSeconds <= windowSeconds(startedIso, stoppedIso) + graceSeconds;
}

export function shortHash(hex: string | null | undefined, ends = 8): string {
  if (!hex) return "";
  return hex.length <= ends * 2 ? hex : `${hex.slice(0, ends)}…${hex.slice(-4)}`;
}

export type RecorderPhase =
  "idle" | "camera" | "ready" | "opening" | "recording" | "sending" | "done" | "error";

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
  reason: string | null;
}

export const RECORDER_START: RecorderState = { phase: "idle", reason: null };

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

export function busyRecording(phase: RecorderPhase): boolean {
  return phase === "opening" || phase === "recording" || phase === "sending";
}

export interface PurchaseLike {
  order: { reference: string } | null;
  store: { name: string } | null;
  store_url: string | null;
  label: string | null;
}

export function purchaseName(p: PurchaseLike): string {
  return p.label || p.store?.name || p.store_url || p.order?.reference || "";
}

export function hasRoom(p: { files: readonly unknown[]; files_max: number }): boolean {
  return p.files.length < p.files_max;
}

export function packingAllowed(status: string, states: readonly string[]): boolean {
  return states.includes(status);
}

export interface PickLike {
  purchase: { id: string; order: { id: string } | null };
}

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

export function togglePick(picked: readonly string[], id: string, max: number): string[] {
  if (picked.includes(id)) return picked.filter((x) => x !== id);
  return picked.length >= max ? [...picked] : [...picked, id];
}
