import type { Tier } from "@/lib/api";

export type TierColorToken =
  | "--tier-none"
  | "--tier-review"
  | "--tier-one"
  | "--tier-several"
  | "--tier-corroborated"
  | "--tier-contested"
  | "--tier-resolved";

export interface TierLook {
  color: TierColorToken;
  ink: "black" | "white";
  chipClassName: string;
}

export const TIER_LOOK: Record<Tier, TierLook> = {
  no_reports: { color: "--tier-none", ink: "black", chipClassName: "bg-tier-none text-black" },
  under_review: {
    color: "--tier-review",
    ink: "black",
    chipClassName: "bg-tier-review text-black",
  },
  under_final_review: {
    color: "--tier-review",
    ink: "black",
    chipClassName: "bg-tier-review text-black",
  },
  disputed: {
    color: "--tier-contested",
    ink: "black",
    chipClassName: "bg-tier-contested text-black",
  },
  single_report: { color: "--tier-one", ink: "black", chipClassName: "bg-tier-one text-black" },
  multiple_reports: {
    color: "--tier-several",
    ink: "black",
    chipClassName: "bg-tier-several text-black",
  },
  corroborated: {
    color: "--tier-corroborated",
    ink: "white",
    chipClassName: "bg-tier-corroborated text-white",
  },
  resolved: {
    color: "--tier-resolved",
    ink: "black",
    chipClassName: "bg-tier-resolved text-black",
  },
};

export function tierLook(code: Tier): TierLook {
  return TIER_LOOK[code];
}
