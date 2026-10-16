/**
 * "Modération › Preuves à masquer" as data: the parts of an opened file, the queue's filters, the
 * box kinds and their colours, the keys, the thresholds, the words the API sends as codes. Adding
 * one = one item here + its words in messages/mod-evidence.json. Pure helpers only (tested in
 * __tests__/data.test.ts): no React, no API call.
 */
import type { IconName } from "@/components/ui";

import type { Box, BoxIn, BoxKind, ImageMatch, QueueItem, Review } from "./api";

/* ---- the parts of an opened file (the frame's segmented buttons, keys 1..4, `?part=`) ---- */

export const PARTS = ["mask", "reading", "similar", "file"] as const;
export type Part = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): Part {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as Part) : "mask";
}

/* ---- the queue ---- */

/** What a file is, from its MIME type: each family has its own tool. */
export const FAMILIES = ["image", "video", "pdf", "other"] as const;
export type Family = (typeof FAMILIES)[number];

export function familyOf(mime: string): Family {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime === "application/pdf") return "pdf";
  return "other";
}

export const FAMILY_ICON: Record<Family, IconName> = {
  image: "image",
  video: "picture",
  pdf: "clipboard",
  other: "list",
};

/** Processing states that are still moving (the page looks again while one is shown). */
export const STILL_PROCESSING = ["pending"] as const;

/** The queue's filters (chips with their counts, from the list the API gave). */
export const FILTERS = [
  { id: "all", test: () => true },
  { id: "toDecide", test: (i) => i.suggested_boxes > 0 },
  { id: "replies", test: (i) => i.entry_role === "respondent" },
  { id: "images", test: (i) => familyOf(i.evidence.mime) === "image" },
  { id: "videos", test: (i) => familyOf(i.evidence.mime) === "video" },
  { id: "documents", test: (i) => ["pdf", "other"].includes(familyOf(i.evidence.mime)) },
  {
    id: "processing",
    test: (i) => (STILL_PROCESSING as readonly string[]).includes(i.evidence.processing_status),
  },
  { id: "failed", test: (i) => i.evidence.processing_status === "failed" },
  { id: "reused", test: (i) => i.evidence.reused_elsewhere },
] as const satisfies readonly { id: string; test: (item: QueueItem) => boolean }[];
export type FilterId = (typeof FILTERS)[number]["id"];

/** A filter is shown only when it holds something (except "all" and the one chosen). */
export function visibleFilters(counts: Record<string, number>, chosen: string): FilterId[] {
  return FILTERS.filter((f) => f.id === "all" || f.id === chosen || (counts[f.id] ?? 0) > 0).map(
    (f) => f.id,
  );
}

/** How many files the queue asks for first, then all the API gives (its maximum is 200). */
export const QUEUE_LIMITS = [50, 200] as const;

const testOf = (f: (typeof FILTERS)[number]) => f.test as (item: QueueItem) => boolean;

export function countFilters(items: readonly QueueItem[]): Record<string, number> {
  return Object.fromEntries(FILTERS.map((f) => [f.id, items.filter(testOf(f)).length]));
}

/** The filter, then the words typed in the list (an id, a kind, a claim id). */
export function applyFilter(
  items: readonly QueueItem[],
  filter: string,
  query: string,
  kindWords: (kind: string) => string = (k) => k,
): QueueItem[] {
  const found = FILTERS.find((f) => f.id === filter);
  const test = found ? testOf(found) : () => true;
  const q = query.trim().toLowerCase();
  return items.filter(
    (i) =>
      test(i) &&
      (!q ||
        i.evidence.id.toLowerCase().includes(q) ||
        i.claim_id.toLowerCase().includes(q) ||
        i.evidence.kind.toLowerCase().includes(q) ||
        kindWords(i.evidence.kind).toLowerCase().includes(q)),
  );
}

/** The files of the same claim still in the queue (the opened one left out). */
export function sameClaim(items: readonly QueueItem[], claimId: string | null, id: string) {
  return claimId ? items.filter((i) => i.claim_id === claimId && i.evidence.id !== id) : [];
}

/** Which file opens after this one left the queue: the next one, else the one before. */
export function nextAfter(ids: readonly string[], id: string): string | null {
  const at = ids.indexOf(id);
  if (at === -1) return ids[0] ?? null;
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

/* ---- how long a file waits ---- */

/** After these many hours a waiting file is shown in amber, then in red. */
export const AGE_HOURS = { warn: 24, late: 72 } as const;
export type AgeLevel = "fresh" | "warn" | "late";
export const AGE_COLOR: Record<AgeLevel, string> = {
  fresh: "var(--faint)",
  warn: "var(--warn-text)",
  late: "var(--red-text)",
};

export function ageLevel(iso: string | null | undefined, now: number): AgeLevel {
  if (!iso) return "fresh";
  const hours = (now - Date.parse(iso)) / 3_600_000;
  if (hours >= AGE_HOURS.late) return "late";
  if (hours >= AGE_HOURS.warn) return "warn";
  return "fresh";
}

/* ---- the boxes ---- */

/** The kinds a moderator can draw (`BoxIn.kind`), in the picker's order. */
export const BOX_KINDS = ["face", "phone", "name", "address", "rib", "plate", "other"] as const;
/**
 * What the words of a screenshot proposed (`RedactionOut.label`): source `ocr` for numbers,
 * e-mails, handles and addresses; a person's `name` comes with source `ai` (the parties' names
 * found in the words, backend services/ai/name_masks.py).
 */
export const BOX_LABELS = ["phone", "email", "handle", "address", "name"] as const;
export type BoxTag = (typeof BOX_KINDS)[number] | (typeof BOX_LABELS)[number];

/** The colour of each kind on the image (strokes and dots; the words sit on a neutral chip). */
export const BOX_COLOR: Record<BoxTag, string> = {
  face: "var(--orange)",
  phone: "var(--red-text)",
  email: "var(--step-blue)",
  handle: "var(--tint-prune)",
  address: "var(--warn-text)",
  name: "var(--step-mint)",
  rib: "var(--tint-ocean)",
  plate: "var(--tint-olive)",
  other: "var(--step-review)",
};
/** The reporter's own zones (a proposal) and a zone being drawn. */
export const REPORTER_COLOR = "var(--text)";
export const DRAFT_COLOR = "var(--red-text)";

export const BOX_SOURCES = ["face_detector", "ocr", "ai", "moderator"] as const;
export const BOX_STATUSES = ["suggested", "confirmed", "rejected"] as const;

/** A box's words: what the screenshot's words showed when they proposed it, else its kind. */
export function boxTag(box: Pick<Box, "kind" | "label">): BoxTag {
  const tag = (box.label ?? box.kind) as BoxTag;
  return tag in BOX_COLOR ? tag : "other";
}

/** The boxes in reading order: top to bottom, then left to right (the list and `n`). */
export function sortBoxes<T extends Pick<Box, "x" | "y">>(boxes: readonly T[]): T[] {
  return [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
}

/** The next box still to decide after `current` (wraps around), else null. */
export function nextUndecided(boxes: readonly Box[], current: string | null): string | null {
  const ordered = sortBoxes(boxes);
  const waiting = ordered.filter((b) => b.status === "suggested");
  if (!waiting.length) return null;
  const at = ordered.findIndex((b) => b.id === current);
  const after = ordered.slice(at + 1).find((b) => b.status === "suggested");
  return (after ?? waiting[0]!).id;
}

/** A zone as shares of the image (0..1). */
export interface Frac {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** The zone between two points of a drag (shares of the shown image, any direction). */
export function rectFromDrag(a: { x: number; y: number }, b: { x: number; y: number }): Frac {
  const x1 = clamp01(Math.min(a.x, b.x));
  const y1 = clamp01(Math.min(a.y, b.y));
  const x2 = clamp01(Math.max(a.x, b.x));
  const y2 = clamp01(Math.max(a.y, b.y));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** A drag shorter than this (image pixels) is a click, not a zone. */
export const MIN_BOX_PX = 6;

/** The zone in the image's own pixels (`width` x `height` of the review), inside the image. */
export function toPixels(fr: Frac, width: number, height: number, kind: BoxKind): BoxIn | null {
  const x = Math.min(width - 1, Math.max(0, Math.round(fr.x * width)));
  const y = Math.min(height - 1, Math.max(0, Math.round(fr.y * height)));
  const w = Math.min(width - x, Math.round(fr.w * width));
  const h = Math.min(height - y, Math.round(fr.h * height));
  if (w < MIN_BOX_PX || h < MIN_BOX_PX) return null;
  return { kind, x, y, w, h };
}

/** A box in shares of the image, for drawing it over the shown size. */
export function toFrac(
  box: { x: number; y: number; w: number; h: number },
  width: number,
  height: number,
): Frac {
  return { x: box.x / width, y: box.y / height, w: box.w / width, h: box.h / height };
}

/* ---- what waits before publishing ---- */

export interface Waiting {
  boxes: number;
  masks: number;
  faces: number;
  total: number;
}

export function waitingOf(review: Review): Waiting {
  const boxes = review.redactions.filter((b) => b.status === "suggested").length;
  const masks = review.reporter_masks.filter((m) => m.decision === null).length;
  const faces = (review.keyframes ?? []).reduce(
    (n, k) => n + k.faces.filter((f) => f.status === "suggested").length,
    0,
  );
  return { boxes, masks, faces, total: boxes + masks + faces };
}

/** Why the API would refuse to publish now (the bar says it before the click). */
export const BLOCKERS = ["processing", "boxes", "masks"] as const;
export type Blocker = (typeof BLOCKERS)[number];

export function blockersOf(review: Review): Blocker[] {
  if (familyOf(review.evidence.mime) !== "image") return [];
  const w = waitingOf(review);
  const out: Blocker[] = [];
  if ((STILL_PROCESSING as readonly string[]).includes(review.processing_status))
    out.push("processing");
  if (w.boxes) out.push("boxes");
  if (w.masks) out.push("masks");
  return out;
}

/** The number on each part's button: what waits there, what was read, what looks alike. */
export function partCounts(review: Review | null): Partial<Record<Part, number>> {
  if (!review) return {};
  const r = review.reading;
  const facts = r
    ? r.phones.length + r.handles.length + r.links.length + r.dates.length + r.amounts.length
    : 0;
  return { mask: waitingOf(review).total, reading: facts, similar: review.similar.length };
}

/* ---- the words of the API's codes (each one listed so `t()` finds it) ---- */

export const CLAIM_STATUSES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
  "removed_by_moderation",
] as const;
export const ENTRY_ROLES = ["claimant", "respondent", "moderator"] as const;
export const ENTRY_TYPES = [
  "opening",
  "response",
  "rebuttal",
  "correction",
  "resolution_request",
  "moderator_note",
] as const;
export const PROCESSING = ["pending", "done", "skipped", "failed"] as const;
/** Kept for the record: the page now shows a processing state as an outline + dot (PROCESSING_DOT). */
export const PROCESSING_CHIP: Record<string, "warn" | "green" | "neutral" | "accent"> = {
  pending: "warn",
  done: "green",
  skipped: "neutral",
  failed: "accent",
};
/** The dot of a processing state on its outline chip: green only when it is over. */
export const PROCESSING_DOT: Record<string, "idle" | "todo" | "done"> = {
  pending: "idle",
  done: "done",
  skipped: "idle",
  failed: "todo",
};

/**
 * The one line of the bar before publishing (`modEvidence.publish`): published, still waiting
 * (the blockers of `blockersOf`), or ready. The head's two chips say the processing state and
 * whether the masked copy is out; this line says what the button waits for.
 */
export type PublishState = "published" | "blocked" | "ready";

export function publishStateOf(review: Review): PublishState {
  if (review.published) return "published";
  return blockersOf(review).length ? "blocked" : "ready";
}
export const MATCH_SOURCES = ["evidence", "store_photo", "original"] as const;
export const MATCH_KINDS = ["identical", "same_photo", "similar"] as const;
/** The reverse-search links the API gives for a public photo, in this order. */
export const WEB_ENGINES = ["google_lens", "tineye", "bing", "yandex"] as const;
/** The facts of a reading, in this order (each a list in `EvidenceReadingOut`). */
export const READING_FACTS = ["phones", "handles", "links", "dates", "amounts"] as const;

/** Codes this page explains in its own words (the others come from `errors.codes`). */
export const OWN_ERRORS = [
  "not_processed",
  "unreviewed_redactions",
  "not_publishable",
  "invalid_box",
  "no_reporter_masks",
  "not_configured",
  "not_public",
  "web_search_failed",
  "conflict_of_interest",
  "forbidden",
  "not_found",
  "network_error",
] as const;

/** A match can be searched on the web only when the photo is public (never an evidence file). */
export function canWebSearch(match: Pick<ImageMatch, "source">): boolean {
  return match.source !== "evidence";
}

/* ---- the image view ---- */

/** Original (every box drawn), masked preview (confirmed boxes solid), the published copy. */
export const VIEWS = ["original", "masked", "published"] as const;
export type View = (typeof VIEWS)[number];

/** Zoom steps of the image (1 = the whole image fits). */
export const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4] as const;

export function zoomStep(current: number, dir: 1 | -1): number {
  const at = ZOOMS.findIndex((z) => z >= current - 1e-6);
  const here = at === -1 ? ZOOMS.length - 1 : at;
  const next = Math.min(ZOOMS.length - 1, Math.max(0, here + dir));
  return ZOOMS[next]!;
}

/** While a file is still processing, the page asks the queue again this often, this many times. */
export const POLL = { everyMs: 6_000, times: 30 } as const;

/* ---- keys ---- */

export const SHORTCUTS = [
  { key: "j", action: "down", scope: "list" },
  { key: "k", action: "up", scope: "list" },
  { key: "Enter", action: "open", scope: "list" },
  { key: "c", action: "confirm", scope: "file" },
  { key: "x", action: "reject", scope: "file" },
  { key: "n", action: "nextBox", scope: "file" },
  { key: "r", action: "draw", scope: "file" },
  { key: "m", action: "view", scope: "file" },
  { key: "+", action: "zoomIn", scope: "file" },
  { key: "-", action: "zoomOut", scope: "file" },
  { key: "0", action: "zoomFit", scope: "file" },
  { key: "a", action: "adopt", scope: "file" },
  { key: "e", action: "dismiss", scope: "file" },
  { key: "p", action: "publish", scope: "file" },
  { key: "Escape", action: "cancel", scope: "file" },
  { key: "?", action: "help", scope: "page" },
] as const;
export type ShortcutAction = (typeof SHORTCUTS)[number]["action"];

export function keyOf(action: ShortcutAction): string {
  return SHORTCUTS.find((s) => s.action === action)!.key;
}

/** The action of a key press (letters in any case), else null. */
export function actionOf(key: string): ShortcutAction | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return SHORTCUTS.find((s) => s.key === k || (k === "=" && s.key === "+"))?.action ?? null;
}

/** How a key is shown in `<Kbd>` ("Enter" stays a word, Escape is "Esc"). */
export function keyLabel(key: string): string {
  if (key === "Escape") return "Esc";
  if (key === "Enter") return "↵";
  return key.length === 1 ? key.toUpperCase() : key;
}

/* ---- small facts ---- */

/** The short form of an id (one rule for every staff page). */
export { shortId } from "@/lib/ids";

/**
 * The metadata the API reads from an image (backend services/imaging.py `extract_metadata`), with
 * the id of their words (`file.metaKeys.<id>`); a key not listed is shown as the API spells it.
 */
export const META_KEYS: Record<string, string> = {
  format: "format",
  width: "width",
  height: "height",
  has_gps: "hasGps",
  "exif.Make": "make",
  "exif.Model": "model",
  "exif.Software": "software",
  "exif.DateTime": "dateTime",
  "exif.DateTimeOriginal": "dateTaken",
  "exif.DateTimeDigitized": "dateDigitized",
};

/** Metadata as flat rows: `exif.Software` -> "Snapseed 2.21". */
export function flattenMeta(meta: Record<string, unknown> | null | undefined, prefix = "") {
  const rows: [string, string][] = [];
  for (const [k, v] of Object.entries(meta ?? {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v))
      rows.push(...flattenMeta(v as Record<string, unknown>, key));
    else rows.push([key, Array.isArray(v) ? v.join(", ") : String(v)]);
  }
  return rows;
}

/** The pathname with the opened file: `/ar/moderation/evidence` -> `/ar/moderation/evidence/<id>`. */
export function casePath(pathname: string, id: string | null): string {
  const base = pathname.replace(/\/moderation\/evidence(?:\/[^/]*)?\/?$/, "/moderation/evidence");
  return id ? `${base}/${encodeURIComponent(id)}` : base;
}

/** The opened file of a pathname (with or without the locale), else null. */
export function caseIdOf(pathname: string): string | null {
  const m = /\/moderation\/evidence\/([^/?#]+)\/?$/.exec(pathname);
  return m ? decodeURIComponent(m[1]!) : null;
}
