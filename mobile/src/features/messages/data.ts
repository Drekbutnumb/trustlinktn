/**
 * The phone's lists for Messages, as data (adding one is adding one item). The website's own lists
 * (filters, the rail, "Qui voit quoi", the events' icons) come from `./web/data` (synced).
 */
import type { IconName } from "@/components/ui";

/** How often the list looks for new messages while it is on screen (website: 30 s). */
export const LIST_POLL_MS = 30_000;
/** How often an open conversation looks for new messages while it is on screen (website: 10 s). */
export const CONVERSATION_POLL_MS = 10_000;
/** The search waits this long after the last letter (website: 250 ms). */
export const SEARCH_DEBOUNCE_MS = 250;
/** Label words are checked this long after typing stops (website: 400 ms). */
export const CHECK_DEBOUNCE_MS = 400;

/** Where a photo comes from: the camera or the gallery (`pickFiles`). */
export const PHOTO_SOURCES: { key: "camera" | "library"; icon: IconName; camera: boolean }[] = [
  { key: "camera", icon: "picture", camera: true },
  { key: "library", icon: "image", camera: false },
];

/** The website's ticket window: the shortest text a ticket accepts (the server says the same). */
export const MIN_REPORT_TEXT = 20;

/** The report's proof buttons and the evidence kind each file is filed under (website `PROOFS`). */
export const REPORT_PROOFS: { key: "shot" | "photo"; icon: IconName; kind: string }[] = [
  { key: "shot", icon: "image", kind: "chat_screenshot" },
  { key: "photo", icon: "picture", kind: "item_photo" },
];

/** What a reported message's ticket carries (website: `openTicket({ subject: "message", ... })`). */
export const REPORT_SUBJECT = "message";

/** The order's steps on the slip and the order state each one stands for (website `STEP_STATUS`). */
export const STEP_STATUS = {
  placed: "pending_confirmation",
  confirmed: "confirmed",
  shipped: "shipped",
  arrived: "delivered",
  received: "received",
} as const;
