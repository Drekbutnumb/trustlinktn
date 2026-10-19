import type { IconName } from "@/components/ui";

export const FILTERS = ["all", "orders", "questions", "unread", "todo"] as const;
export type Filter = (typeof FILTERS)[number];

export const RAIL = ["placed", "confirmed", "shipped", "arrived", "received"] as const;

export const RULES: { key: "only" | "dispute" | "report"; icon: IconName }[] = [
  { key: "only", icon: "eye" },
  { key: "dispute", icon: "scale" },
  { key: "report", icon: "flag" },
];

export const EVENT_ICON: Record<string, IconName> = {
  pending_confirmation: "box",
  confirmed: "check",
  shipped: "truck",
  delivered: "parcel",
  cancelled: "close",
  declined: "close",
  returned: "returns",
  refused: "returns",
  not_picked_up: "returns",
};

export const PAY_FIRST_HINTS = ["d17", "flouci", "acompte", "avance", "virement", "mandat"];

export const MAX_CHARS = 2000;
