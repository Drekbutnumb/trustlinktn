import type { IconName } from "@/components/ui";

export const LIST_POLL_MS = 30_000;
export const CONVERSATION_POLL_MS = 10_000;
export const SEARCH_DEBOUNCE_MS = 250;
export const CHECK_DEBOUNCE_MS = 400;
export const READY_MAX_HEIGHT = 76;

export const PHOTO_SOURCES: { key: "camera" | "library"; icon: IconName; camera: boolean }[] = [
  { key: "camera", icon: "picture", camera: true },
  { key: "library", icon: "image", camera: false },
];

export const REPORT_SUBJECT = "message";

export const STEP_STATUS = {
  placed: "pending_confirmation",
  confirmed: "confirmed",
  shipped: "shipped",
  arrived: "delivered",
  received: "received",
} as const;
