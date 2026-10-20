import type { IconName } from "@/components/ui";

import type {
  Box,
  BoxIn,
  BoxKind,
  EvidenceCite,
  ImageMatch,
  OcrWord,
  QueueItem,
  Review,
} from "./api";

export const PARTS = ["mask", "reading", "similar", "file", "signs"] as const;
export type Part = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): Part {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as Part) : "mask";
}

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

export const STILL_PROCESSING = ["pending"] as const;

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

export function visibleFilters(counts: Record<string, number>, chosen: string): FilterId[] {
  return FILTERS.filter((f) => f.id === "all" || f.id === chosen || (counts[f.id] ?? 0) > 0).map(
    (f) => f.id,
  );
}

export const QUEUE_LIMITS = [50, 200] as const;

const testOf = (f: (typeof FILTERS)[number]) => f.test as (item: QueueItem) => boolean;

export function countFilters(items: readonly QueueItem[]): Record<string, number> {
  return Object.fromEntries(FILTERS.map((f) => [f.id, items.filter(testOf(f)).length]));
}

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

export function sameClaim(items: readonly QueueItem[], claimId: string | null, id: string) {
  return claimId ? items.filter((i) => i.claim_id === claimId && i.evidence.id !== id) : [];
}

export function nextAfter(ids: readonly string[], id: string): string | null {
  const at = ids.indexOf(id);
  if (at === -1) return ids[0] ?? null;
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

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

export const BOX_KINDS = ["face", "phone", "name", "address", "rib", "plate", "other"] as const;
export const BOX_LABELS = ["phone", "email", "handle", "address", "name"] as const;
export type BoxTag = (typeof BOX_KINDS)[number] | (typeof BOX_LABELS)[number];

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
export const REPORTER_COLOR = "var(--text)";
export const CITE_COLOR = "var(--seller)";
export const SIGN_COLOR = "var(--warn-text)";
export const SIGN_CODES = [
  "clock_before_messages",
  "line_compressed_differently",
  "not_a_screen_ratio",
] as const;
export const SIGN_LAYERS = ["lines", "ela", "plain"] as const;
export type SignLayer = (typeof SIGN_LAYERS)[number];

export function signLayers(hasEla: boolean): SignLayer[] {
  return SIGN_LAYERS.filter((l) => l !== "ela" || hasEla);
}

export function signValues(
  params: Record<string, unknown> | undefined,
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params ?? {})) {
    if (typeof v === "number" || typeof v === "string") out[k] = v;
  }
  return out;
}
export const MAX_URL_WORDS = 24;

export function wordsParam(value: string | null | undefined): string[] {
  const ids = (value ?? "")
    .split(",")
    .map((w) => w.trim())
    .filter((w) => /^[a-z0-9]{1,16}$/i.test(w));
  return [...new Set(ids)].slice(0, MAX_URL_WORDS);
}

export function citeMarks(
  words: readonly OcrWord[],
  ids: ReadonlySet<string>,
  width: number,
  height: number,
  page: number | null = null,
): { id: string; text: string; frac: Frac }[] {
  return words
    .filter((w) => ids.has(w.id) && (w.page ?? null) === page)
    .map((w) => ({ id: w.id, text: w.text, frac: toFrac(w, width, height) }));
}

export function citedIds(cited: readonly Pick<EvidenceCite, "words">[]): string[] {
  return [...new Set(cited.flatMap((c) => c.words))];
}
export const DRAFT_COLOR = "var(--red-text)";

export const BOX_SOURCES = ["face_detector", "ocr", "ai", "moderator"] as const;
export const BOX_STATUSES = ["suggested", "confirmed", "rejected"] as const;

export function boxTag(box: Pick<Box, "kind" | "label">): BoxTag {
  const tag = (box.label ?? box.kind) as BoxTag;
  return tag in BOX_COLOR ? tag : "other";
}

export function sortBoxes<T extends Pick<Box, "x" | "y">>(boxes: readonly T[]): T[] {
  return [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
}

export function nextUndecided(boxes: readonly Box[], current: string | null): string | null {
  const ordered = sortBoxes(boxes);
  const waiting = ordered.filter((b) => b.status === "suggested");
  if (!waiting.length) return null;
  const at = ordered.findIndex((b) => b.id === current);
  const after = ordered.slice(at + 1).find((b) => b.status === "suggested");
  return (after ?? waiting[0]!).id;
}

export interface Frac {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function rectFromDrag(a: { x: number; y: number }, b: { x: number; y: number }): Frac {
  const x1 = clamp01(Math.min(a.x, b.x));
  const y1 = clamp01(Math.min(a.y, b.y));
  const x2 = clamp01(Math.max(a.x, b.x));
  const y2 = clamp01(Math.max(a.y, b.y));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export const MIN_BOX_PX = 6;

export function toPixels(fr: Frac, width: number, height: number, kind: BoxKind): BoxIn | null {
  const x = Math.min(width - 1, Math.max(0, Math.round(fr.x * width)));
  const y = Math.min(height - 1, Math.max(0, Math.round(fr.y * height)));
  const w = Math.min(width - x, Math.round(fr.w * width));
  const h = Math.min(height - y, Math.round(fr.h * height));
  if (w < MIN_BOX_PX || h < MIN_BOX_PX) return null;
  return { kind, x, y, w, h };
}

export function toFrac(
  box: { x: number; y: number; w: number; h: number },
  width: number,
  height: number,
): Frac {
  return { x: box.x / width, y: box.y / height, w: box.w / width, h: box.h / height };
}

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

export function partCounts(review: Review | null): Partial<Record<Part, number>> {
  if (!review) return {};
  const r = review.reading;
  const facts = r
    ? r.phones.length + r.handles.length + r.links.length + r.dates.length + r.amounts.length
    : 0;
  return {
    mask: waitingOf(review).total,
    reading: facts,
    similar: review.similar.length,
    ...(review.signs?.signs.length ? { signs: review.signs.signs.length } : {}),
  };
}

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
export const PROCESSING_CHIP: Record<string, "warn" | "green" | "neutral" | "accent"> = {
  pending: "warn",
  done: "green",
  skipped: "neutral",
  failed: "accent",
};
export const PROCESSING_DOT: Record<string, "idle" | "todo" | "done"> = {
  pending: "idle",
  done: "done",
  skipped: "idle",
  failed: "todo",
};

export type PublishState = "published" | "blocked" | "ready";

export function publishStateOf(review: Review): PublishState {
  if (review.published) return "published";
  return blockersOf(review).length ? "blocked" : "ready";
}
export const MATCH_SOURCES = ["evidence", "store_photo", "original"] as const;
export const MATCH_KINDS = ["identical", "same_photo", "similar"] as const;
export const WEB_ENGINES = ["google_lens", "tineye", "bing", "yandex"] as const;
export const READING_FACTS = ["phones", "handles", "links", "dates", "amounts"] as const;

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

export function canWebSearch(match: Pick<ImageMatch, "source">): boolean {
  return match.source !== "evidence";
}

export const VIEWS = ["original", "masked", "published"] as const;
export type View = (typeof VIEWS)[number];

export const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4] as const;

export function zoomStep(current: number, dir: 1 | -1): number {
  const at = ZOOMS.findIndex((z) => z >= current - 1e-6);
  const here = at === -1 ? ZOOMS.length - 1 : at;
  const next = Math.min(ZOOMS.length - 1, Math.max(0, here + dir));
  return ZOOMS[next]!;
}

export const POLL = { everyMs: 6_000, times: 30 } as const;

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

export function actionOf(key: string): ShortcutAction | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return SHORTCUTS.find((s) => s.key === k || (k === "=" && s.key === "+"))?.action ?? null;
}

export function keyLabel(key: string): string {
  if (key === "Escape") return "Esc";
  if (key === "Enter") return "↵";
  return key.length === 1 ? key.toUpperCase() : key;
}

export { shortId } from "@/lib/ids";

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

export function casePath(pathname: string, id: string | null): string {
  const base = pathname.replace(/\/moderation\/evidence(?:\/[^/]*)?\/?$/, "/moderation/evidence");
  return id ? `${base}/${encodeURIComponent(id)}` : base;
}

export function caseIdOf(pathname: string): string | null {
  const m = /\/moderation\/evidence\/([^/?#]+)\/?$/.exec(pathname);
  return m ? decodeURIComponent(m[1]!) : null;
}
