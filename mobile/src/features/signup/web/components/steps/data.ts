import type { SignupStep } from "../../types";

export type StackStepId = Exclude<SignupStep, "done">;

export interface StackStep {
  id: StackStepId;
  gapClassName: string;
}

export const STACK_STEPS: readonly StackStep[] = [
  { id: "phone", gapClassName: "gap-5" },
  { id: "code", gapClassName: "gap-[18px]" },
  { id: "profile", gapClassName: "gap-5" },
];

export const STEP_INDEX: Record<SignupStep, number> = { phone: 0, code: 1, profile: 2, done: 3 };

export type StepStatus = "done" | "active" | "next";

export function stepStatus(index: number, current: SignupStep): StepStatus {
  const at = STEP_INDEX[current];
  return index < at ? "done" : index === at ? "active" : "next";
}
