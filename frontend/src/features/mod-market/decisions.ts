/**
 * The decisions of the Marché moderation and the queue's keyboard: every decision, its key, its
 * reason rule and its ready reasons; the list's keys. Re-exported by data.ts (import from there).
 * Words: messages/mod-market.json (`decisions.<id>`, `ready.<id>.<code>`, `keys.nav.<action>`).
 */
import type { IconName } from "@/components/ui";

import type { Target } from "./data";
/* ------------------------------------------------------------------ */
/* Decisions                                                            */
/* ------------------------------------------------------------------ */

/** What a decision needs to know about the open case. */
export interface CaseFacts {
  kind: Target | "review";
  status: string;
  openReports: number;
  canDecide: boolean;
  /** A removed comment: who removed it (`removed_by`: "author" | "moderator"). */
  removedBy?: string | null;
  /** Its author deleted it (even if a moderator's removal took it over): never restored. */
  authorDeleted?: boolean;
}

export type DecisionId =
  "approve" | "refuse" | "hide" | "restore" | "dismiss" | "remove" | "takeDown";

export interface DecisionDef {
  id: DecisionId;
  /** The key that opens it (lower case; shown upper case in a <Kbd>). */
  key: string;
  icon: IconName;
  variant: "primary" | "secondary" | "outline";
  /** A written reason: required (the author or the store reads it) or optional. */
  reason: "required" | "optional";
  minReason: number;
  maxReason: number;
  /** Cannot be undone from these pages: the dialog says so and the button is the red one. */
  irreversible: boolean;
  applies: (c: CaseFacts) => boolean;
}

/**
 * Every decision of the section, in the order of the action bar. API: `approve` / `refuse`
 * `POST /admin/products/{id}/decision`; `takeDown` `POST /admin/products/{id}/remove`; the others
 * `POST /moderation/market/{target_type}/{target_id}/decision` (a product's reports: dismiss only).
 * Minimum lengths are the API's (`reason_required` below them).
 */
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
    // never what its author deleted (the API answers 409 not_restorable)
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
    // an author's own delete can still be taken over by a moderator's removal (the author is told)
    applies: (c) => c.kind === "pcomment" && (c.status !== "removed" || c.removedBy === "author"),
  },
  {
    id: "takeDown",
    key: "x",
    icon: "close",
    // beside "Approuver" the bar keeps one red button; the window's confirm stays red (irreversible)
    variant: "secondary",
    reason: "required",
    minReason: 3,
    maxReason: 1000,
    irreversible: true,
    applies: (c) => (c.kind === "product" || c.kind === "review") && c.status !== "removed",
  },
];

/** The decisions open on a case (none on one's own content: another moderator decides). */
export function decisionsFor(c: CaseFacts | null): DecisionDef[] {
  if (!c || !c.canDecide) return [];
  return DECISIONS.filter((d) => d.applies(c));
}

/** The decision a key opens on this case, if any. */
export function decisionForKey(c: CaseFacts | null, key: string): DecisionDef | null {
  const k = key.toLowerCase();
  return decisionsFor(c).find((d) => d.key === k) ?? null;
}

/**
 * Ready reasons per decision (words: `ready.<decision>.<code>`): the moderator picks one, then edits
 * the text. Facts about the content, never a word about the person. A store's message asking to be
 * paid first is flagged for the buyer and never removed for that alone: no ready reason says so.
 */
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

/** Why a written reason cannot be sent yet (null = it can). */
export function reasonProblem(def: DecisionDef, text: string): ReasonProblem | null {
  const n = text.trim().length;
  if (n > def.maxReason) return "long";
  if (def.reason === "optional" && n === 0) return null;
  if (n === 0) return "required";
  if (n < def.minReason) return "short";
  return null;
}

/* ------------------------------------------------------------------ */
/* Keyboard                                                             */
/* ------------------------------------------------------------------ */

export type NavAction = "next" | "prev" | "open" | "back" | "filter" | "refresh" | "help";

/** The list's keys (decisions add theirs from DECISIONS). `labels` are what the <Kbd> shows. */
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

/** Keys inside the decision window. */
export const DIALOG_KEYS: readonly { id: "pick" | "send"; labels: readonly string[] }[] = [
  { id: "pick", labels: ["1", "…", "9"] },
  { id: "send", labels: ["Ctrl", "Enter"] },
];

export function navActionOf(key: string): NavAction | null {
  const k = key.toLowerCase();
  return NAV_KEYS.find((n) => n.keys.includes(k))?.action ?? null;
}

/** A cursor moved by `delta` inside a list of `length` (stays on the ends). */
export function moveCursor(length: number, index: number, delta: number): number {
  if (length <= 0) return -1;
  if (index < 0) return delta > 0 ? 0 : length - 1;
  return Math.min(length - 1, Math.max(0, index + delta));
}

/** The case to open once `current` leaves the list: the one after it, else the one before. */
export function nextAfter(keys: readonly string[], current: string | null): string | null {
  if (!current) return keys[0] ?? null;
  const i = keys.indexOf(current);
  if (i === -1) return keys[0] ?? null;
  return keys[i + 1] ?? keys[i - 1] ?? null;
}
