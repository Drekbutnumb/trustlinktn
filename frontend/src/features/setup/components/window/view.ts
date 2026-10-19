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

export interface WindowLocal {
  checking: boolean;
  taken: boolean;
}

export const IDLE: WindowLocal = { checking: false, taken: false };

export function kindOf(store: StoreSetup): WindowKind {
  return store.kind === "here" || store.verification.kind === "native" ? "here" : "page";
}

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

export type StepId = "code" | "read" | "verified" | "email";

export type StepState = 0 | 1 | 2;

export interface WindowStep {
  id: StepId;
  value: string;
  state: StepState;
}

const PAGE_STEPS: readonly StepId[] = ["code", "read", "verified"];
const HERE_STEPS: readonly StepId[] = ["email", "verified"];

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

export interface CodeTime {
  hours: number;
  minutes: string;
  ratio: number;
}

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

export function sizeParts(bytes: number): { unit: "sizeKo" | "sizeMo"; value: number } {
  const kb = bytes / 1024;
  if (kb >= 1024) return { unit: "sizeMo", value: Math.round((kb / 1024) * 10) / 10 };
  return { unit: "sizeKo", value: Math.max(1, Math.round(kb)) };
}

export function digitsOf(text: string, length: number): string {
  return text.replace(/\D/g, "").slice(0, length);
}
