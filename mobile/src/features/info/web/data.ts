// SYNCED FROM frontend/src/features/info/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The fact pages' lists, as data (adding a line is adding one item, with its words in
 * `messages/info.json`). The numbers are never here: they come from `GET /reference` (`rules.ts`).
 */
import type { IconName } from "@/components/ui";

/** The sections of "Règles des litiges", in page order (each is an anchor of the page). */
export const RULE_SECTIONS = ["file", "public", "turns", "end", "appeal"] as const;
export type RuleSection = (typeof RULE_SECTIONS)[number];

/** "Déposer une réclamation": one fact per line. */
export const FILE_FACTS = ["what", "photo", "immutable", "others"] as const;

/** The three public states of a dispute (they describe the evidence), in the order they come. */
export const PUBLIC_STATES: readonly {
  key: "unverified" | "final_review" | "verified";
  icon: IconName;
  border: string;
  text: string;
}[] = [
  { key: "unverified", icon: "clock", border: "border-dashed border-line-hi", text: "text-muted" },
  { key: "final_review", icon: "sparkles", border: "border-warn-text", text: "text-warn-text" },
  { key: "verified", icon: "verify", border: "border-ok-line", text: "text-green" },
];

/** "Les tours et leurs délais": one fact per line. */
export const TURN_FACTS = ["answer", "turns", "ajout", "rounds", "late", "proof"] as const;

/** Who sets an outcome (`claim_outcomes.set_by`), in the order the page explains them. */
export const OUTCOME_GROUPS = ["both_parties", "system", "moderator"] as const;
export type OutcomeGroup = (typeof OUTCOME_GROUPS)[number];

/** "Faire appel": one fact per line. */
export const APPEAL_FACTS = ["window", "other"] as const;

/** Who may see a thing ("Qui voit quoi"); each has its words under `info.privacy.who`. */
export type Viewer =
  "you" | "other" | "staff" | "everyone" | "verifiedStores" | "orderStore" | "concerned" | "nobody";

/** "Qui voit quoi": each thing, who sees it, and how (its note). */
export type WhoSeesKey =
  | "originals"
  | "masked"
  | "phone"
  | "identity"
  | "storeNumber"
  | "people"
  | "buyerReport"
  | "buyerRecord"
  | "storeFacts"
  | "conversations"
  | "score";

export const WHO_SEES: readonly { key: WhoSeesKey; icon: IconName; who: readonly Viewer[] }[] = [
  { key: "originals", icon: "image", who: ["you", "other", "staff"] },
  { key: "masked", icon: "eyeOff", who: ["everyone"] },
  { key: "phone", icon: "phone", who: ["you", "staff"] },
  { key: "identity", icon: "user", who: ["you", "staff"] },
  { key: "storeNumber", icon: "storefront", who: ["everyone"] },
  { key: "people", icon: "users", who: ["concerned", "verifiedStores", "staff"] },
  { key: "buyerReport", icon: "clipboard", who: ["verifiedStores"] },
  { key: "buyerRecord", icon: "list", who: ["you", "orderStore"] },
  { key: "storeFacts", icon: "eye", who: ["everyone"] },
  { key: "conversations", icon: "chat", who: ["you", "other"] },
  { key: "score", icon: "lock", who: ["nobody"] },
];

/** "Comment c'est gardé": one fact per line. */
export const KEPT_FACTS = ["numbers", "passwords", "logged"] as const;

/** The links of the footer line (drawings home, orders, post), after "Comment on vérifie". */
export const FACT_LINKS = ["rules", "privacy", "help"] as const;
export type FactLink = (typeof FACT_LINKS)[number];
