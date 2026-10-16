// SYNCED FROM frontend/src/features/settings/../shell/tickets/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The ticket window's rules (pure, tested in `__tests__/tickets.test.ts`): which of the four
 * questions are answered, where "Continuer" and "Retour" go (a subject with nothing to point at
 * skips "Lequel"), and the question number shown ("QUESTION 2 SUR 3").
 */
import { MIN_TEXT } from "./data";

export type TicketStep = 1 | 2 | 3 | 4;

export interface TicketDraft {
  subject: string | null;
  /** The subject points at something ("Lequel, exactement ?"). */
  needsTarget: boolean;
  proofRequired: boolean;
  targetId: string | null;
  link: string;
  reason: string | null;
  text: string;
  /** The text holds a label word (the community's check). */
  textBad: boolean;
  proofs: number;
}

/** Whether each question is answered, in order. */
export function answered(d: TicketDraft): [boolean, boolean, boolean, boolean] {
  return [
    !!d.subject,
    !d.needsTarget || !!d.targetId || d.link.trim().length > 8,
    !!d.reason,
    d.text.trim().length >= MIN_TEXT && !d.textBad && (!d.proofRequired || d.proofs > 0),
  ];
}

export function nextStep(step: TicketStep, d: TicketDraft): TicketStep {
  if (step === 1 && !d.needsTarget) return 3;
  return Math.min(4, step + 1) as TicketStep;
}

export function previousStep(step: TicketStep, d: TicketDraft): TicketStep {
  if (step === 3 && !d.needsTarget) return 1;
  return Math.max(1, step - 1) as TicketStep;
}

/** The number shown in "QUESTION n SUR total". */
export function questionNumber(step: TicketStep, d: TicketDraft): { n: number; total: number } {
  const total = d.needsTarget || !d.subject ? 4 : 3;
  const n = !d.needsTarget && d.subject && step >= 3 ? step - 1 : step;
  return { n, total };
}

/** A link worth sending as "which one" (the drawing: more than 8 characters). */
export function linkOf(text: string): string | null {
  const t = text.trim();
  return t.length > 8 ? t : null;
}
