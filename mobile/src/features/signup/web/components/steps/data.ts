// SYNCED FROM frontend/src/features/signup/components/steps/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The accordion of the sign-up page (docs/design/signup-desktop.dc.html, left column): the three
 * steps always visible, in order. `StepStack` maps this list; the step's words live under
 * `signup.stack.steps.<id>.*`. The ending card ("Compte créé" / "Vérifiez votre boutique") is
 * not a step of the list: it appears after the last one once the account exists.
 */
import type { SignupStep } from "../../types";

export type StackStepId = Exclude<SignupStep, "done">;

export interface StackStep {
  id: StackStepId;
  /** Gap between the open card's parts (drawing: 20px, 18px for the code card). */
  gapClassName: string;
}

export const STACK_STEPS: readonly StackStep[] = [
  { id: "phone", gapClassName: "gap-5" },
  { id: "code", gapClassName: "gap-[18px]" },
  { id: "profile", gapClassName: "gap-5" },
];

/** Where the flow is on the list: 0 = phone ... 3 = the ending card. */
export const STEP_INDEX: Record<SignupStep, number> = { phone: 0, code: 1, profile: 2, done: 3 };

export type StepStatus = "done" | "active" | "next";

export function stepStatus(index: number, current: SignupStep): StepStatus {
  const at = STEP_INDEX[current];
  return index < at ? "done" : index === at ? "active" : "next";
}
