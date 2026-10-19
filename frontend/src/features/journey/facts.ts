import { DEMO_NUMBERS, withoutCountryCode } from "@/lib/demo";

export const JOURNEY_DEMO = {
  amount: "89,500 DT",
  number: withoutCountryCode(DEMO_NUMBERS.anyTunisian),
  date: "12/09",
  confidence: 92,
  checks: ["number", "amount", "unique"],
} as const;

export type JourneyCheckId = (typeof JOURNEY_DEMO.checks)[number];
