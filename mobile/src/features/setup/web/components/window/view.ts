// SYNCED FROM frontend/src/features/setup/components/window/view.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Which screen of the verification window shows, from where the store stands (`GET /me/store`)
 * and what the window is doing right now. Pure functions, tested in `__tests__/view.test.ts`.
 *
 * Drawing start-desktop `w.*`: `code`, `checking`, `notfound`, `mail`, `done`. The window also
 * shows the states the drawing puts on the page's hero (`review`, `taken`) with the hero's words,
 * a moderator's refusal (`refused`) and a code to renew (`renew` after 48 h, `start` when the
 * page has none yet).
 */
import { CODE_VALID_HOURS } from "./data";
import type { StoreSetup } from "../../api";

export type WindowView =
  | "code"
  | "checking"
  | "notfound"
  | "review"
  | "taken"
  | "refused"
  | "renew"
  | "start"
  | "mail"
  | "done";

export type WindowKind = "page" | "here";

/** What the window itself knows that the server has not said yet. */
export interface WindowLocal {
  /** "Vérifier maintenant" was pressed and the answer has not come back. */
  checking: boolean;
  /** A new code was refused with `store_already_verified`. */
  taken: boolean;
}

export const IDLE: WindowLocal = { checking: false, taken: false };

/** A store born here (no outside page: its e-mail verifies it). */
export function kindOf(store: StoreSetup): WindowKind {
  return store.kind === "here" || store.verification.kind === "native" ? "here" : "page";
}

/** `last_check_result` of a reading that did not find the code (api map 6.1). */
function readFailed(result: string | null | undefined): boolean {
  return Boolean(result) && result !== "code_found" && result !== "store_already_verified";
}

export function viewOf(store: StoreSetup, local: WindowLocal = IDLE): WindowView {
  const v = store.verification;
  if (v.state === "verified") return "done";
  if (kindOf(store) === "here") return "mail";
  if (local.taken) return "taken";
  if (local.checking || v.state === "checking") return "checking";
  switch (v.state) {
    case "review":
      return "review";
    case "refused":
      return "refused";
    case "expired":
      return "renew";
    case "none":
      return "start";
    default:
      if (v.last_check_result === "store_already_verified") return "taken";
      return readFailed(v.last_check_result) ? "notfound" : "code";
  }
}

/* ---------- the steps on the left ---------- */

export type StepId = "code" | "read" | "verified" | "email";

/** Node state of a step (drawing `wn`): 2 done, 1 current, 0 to come. */
export type StepState = 0 | 1 | 2;

export interface WindowStep {
  id: StepId;
  /** The key of its second line under `steps.<id>`. */
  value: string;
  state: StepState;
}

const PAGE_STEPS: readonly StepId[] = ["code", "read", "verified"];
const HERE_STEPS: readonly StepId[] = ["email", "verified"];

/** Index of the current step (drawing `wIdx`): the code to publish, else the reading. */
export function currentStep(kind: WindowKind, view: WindowView): number {
  if (kind === "here") return view === "done" ? 1 : 0;
  if (view === "done") return 2;
  return view === "code" || view === "renew" || view === "start" || view === "refused" ? 0 : 1;
}

function stepValue(id: StepId, kind: WindowKind, view: WindowView): string {
  const done = view === "done";
  switch (id) {
    case "code":
      if (view === "code") return "todo";
      return view === "renew" || view === "start" || view === "refused" ? "renew" : "done";
    case "read":
      if (view === "checking") return "checking";
      if (view === "notfound") return "notfound";
      if (done) return "found";
      if (view === "review" || view === "taken" || view === "refused") return view;
      return "idle";
    case "verified":
      return done ? kind : "todo";
    case "email":
      return done ? "done" : "todo";
  }
}

export function stepsOf(kind: WindowKind, view: WindowView): WindowStep[] {
  const ids = kind === "here" ? HERE_STEPS : PAGE_STEPS;
  const current = currentStep(kind, view);
  return ids.map((id, index) => ({
    id,
    value: stepValue(id, kind, view),
    state: view === "done" || index < current ? 2 : index === current ? 1 : 0,
  }));
}

export function stepCount(kind: WindowKind): number {
  return kind === "here" ? HERE_STEPS.length : PAGE_STEPS.length;
}

/* ---------- the code's time ---------- */

export interface CodeTime {
  hours: number;
  /** Two digits ("05"). */
  minutes: string;
  /** Share of the 48 h left, 0..1 (the ring). */
  ratio: number;
}

/** Time left on a code from `expires_at` (drawing: "47 h 58 valable" and its ring). */
export function codeTime(expiresAt: string | null | undefined, now: number): CodeTime | null {
  if (!expiresAt) return null;
  const end = Date.parse(expiresAt);
  if (Number.isNaN(end)) return null;
  const left = Math.max(0, end - now);
  const totalMinutes = Math.floor(left / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = String(totalMinutes % 60).padStart(2, "0");
  const ratio = Math.min(1, left / (CODE_VALID_HOURS * 3_600_000));
  return { hours, minutes, ratio };
}

/* ---------- the picked file ---------- */

/** A file size in plain words: "348 Ko" under 1 Mo, "1,2 Mo" above (drawing `pickFile`). */
export function sizeParts(bytes: number): { unit: "sizeKo" | "sizeMo"; value: number } {
  const kb = bytes / 1024;
  if (kb >= 1024) return { unit: "sizeMo", value: Math.round((kb / 1024) * 10) / 10 };
  return { unit: "sizeKo", value: Math.max(1, Math.round(kb)) };
}

/* ---------- the code boxes ---------- */

/** Digits only, at most `length` (a pasted "123 456" or "Code : 123456" gives "123456"). */
export function digitsOf(text: string, length: number): string {
  return text.replace(/\D/g, "").slice(0, length);
}
