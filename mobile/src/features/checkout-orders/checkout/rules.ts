// SYNCED FROM frontend/src/features/checkout-orders/../checkout/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The ordering page's rules (pure, tested in `__tests__/rules.test.ts`; drawing order-desktop): the four
 * steps and when each is ready, how full the order slip is (de / pour / quoi / quand), and what the
 * bottom button says. One order = one store; the server checks everything again.
 */

export const STEPS = ["product", "delivery", "data", "confirm"] as const;
export type Step = (typeof STEPS)[number];

export interface LineState {
  /** Every axis of the product has a value. */
  optionsComplete: boolean;
  quantity: number;
  inStock: boolean;
}

export interface CheckoutState {
  lines: LineState[];
  mode: string | null;
  governorate: string | null;
  city: string;
  address: string;
  recipient: string;
  /** The store delivers to the governorate (or the mode is a pickup). */
  delivered: boolean;
  consent: boolean;
  commitment: boolean;
}

export function stepReady(step: Step, s: CheckoutState): boolean {
  switch (step) {
    case "product":
      return (
        s.lines.length > 0 && s.lines.every((l) => l.optionsComplete && l.quantity > 0 && l.inStock)
      );
    case "delivery":
      if (!s.mode) return false;
      if (s.mode === "pickup") return s.recipient.trim().length > 1;
      return (
        !!s.governorate &&
        s.delivered &&
        s.city.trim().length > 1 &&
        s.address.trim().length > 4 &&
        s.recipient.trim().length > 1
      );
    case "data":
      return s.consent;
    case "confirm":
      return s.commitment && STEPS.slice(0, 3).every((x) => stepReady(x, s));
  }
}

/** The slip's four parts filled (de is the store, always known). */
export function slipFilled(s: CheckoutState): number {
  return (
    1 + (stepReady("delivery", s) ? 1 : 0) + (stepReady("product", s) ? 1 : 0) + (s.mode ? 1 : 0)
  );
}

/** The first step that is not ready (the one the page opens), or "confirm". */
export function currentStep(s: CheckoutState): Step {
  return STEPS.find((x) => x !== "confirm" && !stepReady(x, s)) ?? "confirm";
}
