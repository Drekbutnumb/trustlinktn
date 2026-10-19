import type { IconName } from "@/components/ui";

import type { Target } from "./data";

export interface CaseFacts {
  kind: Target | "review";
  status: string;
  openReports: number;
  canDecide: boolean;
  removedBy?: string | null;
  authorDeleted?: boolean;
}

export type DecisionId =
  "approve" | "refuse" | "hide" | "restore" | "dismiss" | "remove" | "takeDown";

export interface DecisionDef {
  id: DecisionId;
  key: string;
  icon: IconName;
  variant: "primary" | "secondary" | "outline";
  reason: "required" | "optional";
  minReason: number;
  maxReason: number;
  irreversible: boolean;
  applies: (c: CaseFacts) => boolean;
}

export const DECISIONS: readonly DecisionDef[] = [
  {
    id: "approve",
    key: "a",
    icon: "check",
    variant: "primary",
    reason: "optional",
    minReason: 0,
    maxReason: 1000,
    irreversible: false,
    applies: (c) => c.kind === "review",
  },
  {
    id: "refuse",
    key: "r",
    icon: "returns",
    variant: "secondary",
    reason: "required",
    minReason: 3,
    maxReason: 1000,
    irreversible: false,
    applies: (c) => c.kind === "review",
  },
  {
    id: "hide",
    key: "h",
    icon: "eyeOff",
    variant: "secondary",
    reason: "required",
    minReason: 5,
    maxReason: 2000,
    irreversible: false,
    applies: (c) => c.kind === "pcomment" && c.status === "visible",
  },
  {
    id: "restore",
    key: "u",
    icon: "reset",
    variant: "secondary",
    reason: "optional",
    minReason: 0,
    maxReason: 2000,
    irreversible: false,
    applies: (c) =>
      c.kind === "pcomment" &&
      (c.status === "hidden" || c.status === "removed") &&
      !c.authorDeleted,
  },
  {
    id: "dismiss",
    key: "d",
    icon: "shieldCheck",
    variant: "outline",
    reason: "optional",
    minReason: 0,
    maxReason: 2000,
    irreversible: false,
    applies: (c) => c.kind !== "review" && c.openReports > 0,
  },
  {
    id: "remove",
    key: "x",
    icon: "close",
    variant: "primary",
    reason: "required",
    minReason: 5,
    maxReason: 2000,
    irreversible: false,
    applies: (c) => c.kind === "pcomment" && (c.status !== "removed" || c.removedBy === "author"),
  },
  {
    id: "takeDown",
    key: "x",
    icon: "close",
    variant: "secondary",
    reason: "required",
    minReason: 3,
    maxReason: 1000,
    irreversible: true,
    applies: (c) => (c.kind === "product" || c.kind === "review") && c.status !== "removed",
  },
];

export function decisionsFor(c: CaseFacts | null): DecisionDef[] {
  if (!c || !c.canDecide) return [];
  return DECISIONS.filter((d) => d.applies(c));
}

export function decisionForKey(c: CaseFacts | null, key: string): DecisionDef | null {
  const k = key.toLowerCase();
  return decisionsFor(c).find((d) => d.key === k) ?? null;
}

export const READY_REASONS: Record<DecisionId, readonly string[]> = {
  approve: ["complete", "photos_match", "label_visible"],
  refuse: ["missing_composition", "missing_volume", "label_not_shown", "health_claim", "forbidden"],
  hide: ["personal_info", "names_person", "offensive", "off_topic"],
  restore: ["no_rule_broken", "context"],
  dismiss: ["no_rule_broken", "experience", "question"],
  remove: ["personal_info", "names_person", "offensive", "spam"],
  takeDown: ["forbidden", "photos_mismatch", "photo_person", "duplicate"],
};

export type ReasonProblem = "required" | "short" | "long";

export function reasonProblem(def: DecisionDef, text: string): ReasonProblem | null {
  const n = text.trim().length;
  if (n > def.maxReason) return "long";
  if (def.reason === "optional" && n === 0) return null;
  if (n === 0) return "required";
  if (n < def.minReason) return "short";
  return null;
}

export type NavAction = "next" | "prev" | "open" | "back" | "filter" | "refresh" | "help";

export const NAV_KEYS: readonly {
  action: NavAction;
  keys: readonly string[];
  labels: readonly string[];
}[] = [
  { action: "next", keys: ["j", "arrowdown"], labels: ["J", "↓"] },
  { action: "prev", keys: ["k", "arrowup"], labels: ["K", "↑"] },
  { action: "open", keys: ["enter", "o"], labels: ["Enter", "O"] },
  { action: "back", keys: ["escape"], labels: ["Esc"] },
  { action: "filter", keys: ["/"], labels: ["/"] },
  { action: "refresh", keys: ["."], labels: ["."] },
  { action: "help", keys: ["?"], labels: ["?"] },
];

export const DIALOG_KEYS: readonly { id: "pick" | "send"; labels: readonly string[] }[] = [
  { id: "pick", labels: ["1", "…", "9"] },
  { id: "send", labels: ["Ctrl", "Enter"] },
];

export function navActionOf(key: string): NavAction | null {
  const k = key.toLowerCase();
  return NAV_KEYS.find((n) => n.keys.includes(k))?.action ?? null;
}

export function moveCursor(length: number, index: number, delta: number): number {
  if (length <= 0) return -1;
  if (index < 0) return delta > 0 ? 0 : length - 1;
  return Math.min(length - 1, Math.max(0, index + delta));
}

export function nextAfter(keys: readonly string[], current: string | null): string | null {
  if (!current) return keys[0] ?? null;
  const i = keys.indexOf(current);
  if (i === -1) return keys[0] ?? null;
  return keys[i + 1] ?? keys[i - 1] ?? null;
}
