export const STEPS = ["product", "delivery", "data", "confirm"] as const;
export type Step = (typeof STEPS)[number];

export interface LineState {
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
        s.address.trim().length >= ADDRESS_MIN &&
        s.recipient.trim().length > 1
      );
    case "data":
      return s.consent;
    case "confirm":
      return s.commitment && STEPS.slice(0, 3).every((x) => stepReady(x, s));
  }
}

export function slipFilled(s: CheckoutState): number {
  return (
    1 + (stepReady("delivery", s) ? 1 : 0) + (stepReady("product", s) ? 1 : 0) + (s.mode ? 1 : 0)
  );
}

export const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Day = (typeof WEEK)[number];

export interface HoursGroup {
  from: Day;
  to: Day;
  ranges: string[];
}

export function hoursGroups(
  days: Partial<Record<Day, string[][]>> | null | undefined,
): HoursGroup[] {
  const out: HoursGroup[] = [];
  for (const day of WEEK) {
    const ranges = (days?.[day] ?? [])
      .filter((r) => Array.isArray(r) && r.length === 2)
      .map((r) => `${r[0]}–${r[1]}`);
    if (ranges.length === 0) continue;
    const last = out[out.length - 1];
    const previous = WEEK[WEEK.indexOf(day) - 1];
    if (last && last.to === previous && last.ranges.join() === ranges.join()) last.to = day;
    else out.push({ from: day, to: day, ranges });
  }
  return out;
}

export function currentStep(s: CheckoutState): Step {
  return STEPS.find((x) => x !== "confirm" && !stepReady(x, s)) ?? "confirm";
}

export const ADDRESS_MIN = 5;

export type Missing =
  | "options"
  | "stock"
  | "mode"
  | "governorate"
  | "notDelivered"
  | "city"
  | "address"
  | "addressShort"
  | "recipient"
  | "consent"
  | "commitment";

export function missingOf(step: Step, s: CheckoutState): Missing | null {
  if (stepReady(step, s)) return null;
  switch (step) {
    case "product":
      if (s.lines.some((l) => !l.inStock)) return "stock";
      return "options";
    case "delivery":
      if (!s.mode) return "mode";
      if (s.mode !== "pickup") {
        if (!s.governorate) return "governorate";
        if (!s.delivered) return "notDelivered";
        if (s.city.trim().length <= 1) return "city";
        if (!s.address.trim()) return "address";
        if (s.address.trim().length < ADDRESS_MIN) return "addressShort";
      }
      return "recipient";
    case "data":
      return "consent";
    case "confirm": {
      const before = STEPS.slice(0, 3).find((x) => !stepReady(x, s));
      return before ? missingOf(before, s) : "commitment";
    }
  }
}

export function defaultMode(modes: readonly { code: string }[]): string | null {
  return modes.length === 1 ? modes[0].code : null;
}

export function confirmedAtOnce(status: string | null | undefined): boolean {
  return status === "confirmed";
}
