import type { IconName } from "@/components/ui";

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

export const MIN_TEXT = 20;
