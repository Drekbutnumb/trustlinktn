// SYNCED FROM frontend/src/features/settings/../shell/tickets/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The ticket window's lists, as data (drawing settings-desktop, the ticket window). Subjects and
 * reasons themselves come from the API (lookups); here only their look and the proof buttons.
 */
import type { IconName } from "@/components/ui";

/** The subjects the window knows a look and a hint for (lookup codes; a new one gets a neutral look). */
export const KNOWN_SUBJECTS = [
  "product",
  "store",
  "buyer",
  "post",
  "review",
  "message",
  "delivery",
  "account",
  "idea",
] as const;

/** A subject's icon and colour (the tile and the slip). Unknown subjects get a neutral look. */
export const SUBJECT_LOOK: Record<
  (typeof KNOWN_SUBJECTS)[number],
  { icon: IconName; color: string }
> = {
  product: { icon: "tag", color: "var(--step-amber)" },
  store: { icon: "storefront", color: "var(--step-amber)" },
  buyer: { icon: "user", color: "var(--step-amber)" },
  post: { icon: "chat", color: "var(--step-blue)" },
  review: { icon: "star", color: "var(--step-blue)" },
  message: { icon: "message", color: "var(--step-blue)" },
  delivery: { icon: "truck", color: "var(--step-mint)" },
  account: { icon: "shield", color: "var(--step-mint)" },
  idea: { icon: "sparkles", color: "var(--step-review)" },
};

/** The three proof buttons and the evidence kind each file is filed under. */
export const PROOFS: {
  key: "shot" | "photo" | "file";
  icon: IconName;
  kind: string;
  accept: string;
}[] = [
  {
    key: "shot",
    icon: "image",
    kind: "chat_screenshot",
    accept: "image/png,image/jpeg,image/webp",
  },
  { key: "photo", icon: "picture", kind: "item_photo", accept: "image/png,image/jpeg,image/webp" },
  { key: "file", icon: "clipboard", kind: "other", accept: "image/*,application/pdf,video/mp4" },
];

/** The shortest text a ticket accepts (the server says the same). */
export const MIN_TEXT = 20;
