import type { CompanyTarget } from "./data";

export type About = "store" | "number" | "company" | "buyer";

export interface ProofState {
  id: string;
  kind: string;
  image: boolean;
  toMask: boolean;
  masked: boolean;
}

export interface ClaimDraftState {
  about: About;
  targetOk: boolean;
  title: string;
  text: string;
  incidentDate: string;
  labels: string[];
  required: string[][];
  proofs: ProofState[];
  minPhotos: number;
  consent: boolean;
}

export type CheckKey =
  "target" | "story" | "date" | "facts" | "required" | "photo" | "masking" | "consent";

export interface Check {
  key: CheckKey;
  state: "ok" | "todo" | "warn";
  n?: number;
}

const TITLE_MIN = 8;
const TEXT_MIN = 30;

export function checklist(s: ClaimDraftState, today: string): Check[] {
  const kinds = new Set(s.proofs.map((p) => p.kind));
  const photos = s.proofs.filter((p) => p.image).length;
  const unmasked = s.proofs.filter((p) => p.toMask && !p.masked).length;
  const dateOk = !!s.incidentDate && s.incidentDate <= today;
  const written = s.title.trim().length > 0 || s.text.trim().length > 0;
  const anyProof = s.proofs.length > 0;
  return [
    { key: "target", state: s.targetOk ? "ok" : "todo" },
    {
      key: "story",
      state: s.title.trim().length >= TITLE_MIN && s.text.trim().length >= TEXT_MIN ? "ok" : "todo",
    },
    { key: "date", state: dateOk ? "ok" : "todo" },
    { key: "facts", state: s.labels.length > 0 ? "warn" : written ? "ok" : "todo" },
    {
      key: "required",
      state:
        anyProof && s.required.every((group) => group.some((k) => kinds.has(k))) ? "ok" : "todo",
    },
    { key: "photo", state: photos >= s.minPhotos ? "ok" : "todo" },
    { key: "masking", state: unmasked > 0 ? "warn" : anyProof ? "ok" : "todo", n: unmasked },
    { key: "consent", state: s.consent ? "ok" : "todo" },
  ];
}

export function canSend(checks: Check[]): boolean {
  return checks.every((c) => c.state === "ok" || c.key === "masking");
}

export function directionOf(about: About): "buyer_to_seller" | "seller_to_buyer" | "to_delivery" {
  return about === "company"
    ? "to_delivery"
    : about === "buyer"
      ? "seller_to_buyer"
      : "buyer_to_seller";
}

export function aboutOf(direction: string | null | undefined): About | null {
  if (direction === "to_delivery") return "company";
  if (direction === "seller_to_buyer") return "buyer";
  if (direction === "buyer_to_seller") return "store";
  return null;
}

export function isPrivateTarget(about: About, companyTarget: CompanyTarget): boolean {
  return (
    about === "number" || about === "buyer" || (about === "company" && companyTarget === "agent")
  );
}

const PHONE = /(?:\+?216[\s.-]?)?\b[2-9]\d[\s.-]?\d{3}[\s.-]?\d{3}\b/g;

export function numbersIn(text: string): string[] {
  return Array.from(new Set(text.match(PHONE) ?? [])).slice(0, 4);
}

export function maskNational(national: string): string {
  return `•• ••• ${national.slice(-3)}`;
}

export interface WantedRow {
  kinds: string[];
  required: boolean;
  ok: boolean;
}

export function wantedRows(
  required: readonly (readonly string[])[],
  recommended: readonly string[],
  proofKinds: readonly string[],
  activeKinds?: ReadonlySet<string>,
): WantedRow[] {
  const have = new Set(proofKinds);
  const asked = new Set(required.flat());
  const known = (k: string) => !activeKinds || activeKinds.has(k);
  const rows: WantedRow[] = required
    .map((group) => group.filter(known))
    .filter((group) => group.length > 0)
    .map((group) => ({ kinds: [...group], required: true, ok: group.some((k) => have.has(k)) }));
  for (const kind of recommended) {
    if (asked.has(kind) || !known(kind)) continue;
    rows.push({ kinds: [kind], required: false, ok: have.has(kind) });
  }
  return rows;
}

export function kindForFile(kinds: readonly string[], mime: string): string {
  const video = mime.startsWith("video/");
  return (
    kinds.find((k) => k.includes("video") === video) ??
    kinds.find((k) => !k.includes("video")) ??
    kinds[0] ??
    "other"
  );
}

export interface Refusal {
  reason: "format" | "size" | "other" | "duplicate" | "noProduct";
  maxMb?: number;
  of?: number;
}

export const PHOTO_KINDS: readonly string[] = ["item_photo"];
export const SCREENSHOT_KIND = "chat_screenshot";

export function screenshotInPhotoSlot(p: {
  kind: string;
  looksLike?: string | null;
  kindKept?: boolean;
}): boolean {
  return PHOTO_KINDS.includes(p.kind) && p.looksLike === "screenshot" && !p.kindKept;
}

export function showsNoProduct(p: { kind: string; looksLike?: string | null }): boolean {
  return PHOTO_KINDS.includes(p.kind) && p.looksLike === "no_product";
}

export function duplicateOf(
  proofs: readonly { id: string; key: string }[],
  sameAs: string | null | undefined,
  self: string,
): number | null {
  if (!sameAs) return null;
  const at = proofs.findIndex((p) => p.id === sameAs && p.key !== self);
  return at < 0 ? null : at + 1;
}

export function refusalOf(code: string, details?: Record<string, unknown> | null): Refusal {
  if (code === "invalid_file_type") return { reason: "format" };
  if (code === "file_too_large") {
    const max = details?.max_mb;
    return typeof max === "number"
      ? { reason: "size", maxMb: Math.round(max) }
      : { reason: "size" };
  }
  return { reason: "other" };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SAME = 1e-3;

function sameBox(a: Box, b: Box): boolean {
  return (
    Math.abs(a.x - b.x) < SAME &&
    Math.abs(a.y - b.y) < SAME &&
    Math.abs(a.w - b.w) < SAME &&
    Math.abs(a.h - b.h) < SAME
  );
}

export function readMasks(saved: readonly Box[], suggestions: readonly Box[]) {
  const hidden = suggestions.map((s) => saved.some((b) => sameBox(b, s)));
  const drawn = saved.filter((b) => !suggestions.some((s) => sameBox(b, s)));
  return { hidden, drawn: drawn.map((b) => ({ ...b })) };
}

export function masksToSave(
  suggestions: readonly Box[],
  hidden: readonly boolean[],
  drawn: readonly Box[],
): Box[] {
  const pick = (b: Box) => ({ x: b.x, y: b.y, w: b.w, h: b.h });
  return [...suggestions.filter((_, i) => hidden[i]).map(pick), ...drawn.map(pick)];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function boxBetween(ax: number, ay: number, bx: number, by: number, min = 0.01): Box | null {
  const x = clamp(Math.min(ax, bx), 0, 1);
  const y = clamp(Math.min(ay, by), 0, 1);
  const w = clamp(Math.max(ax, bx), 0, 1) - x;
  const h = clamp(Math.max(ay, by), 0, 1) - y;
  return w >= min && h >= min ? { x, y, w, h } : null;
}

export function moveBox(b: Box, dx: number, dy: number): Box {
  return { ...b, x: clamp(b.x + dx, 0, 1 - b.w), y: clamp(b.y + dy, 0, 1 - b.h) };
}

export interface StoryLine {
  date: string;
  time: string;
  text: string;
}

export function timelineOf(lines: readonly StoryLine[]): { at: string; event: string }[] | null {
  const out = lines
    .filter((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.date) && l.text.trim())
    .map((l) => ({
      at: `${l.date}T${/^\d{2}:\d{2}$/.test(l.time) ? l.time : "00:00"}:00`,
      event: l.text.trim().slice(0, 300),
    }));
  return out.length > 0 ? out : null;
}

export function limitReached(counts: { filed_today: number; claims_per_user_per_day: number }) {
  return counts.claims_per_user_per_day > 0 && counts.filed_today >= counts.claims_per_user_per_day;
}

export function orderDay(lastEventAt: string | null | undefined, createdAt: string, today: string) {
  const day = (lastEventAt ?? createdAt).slice(0, 10);
  return day > today ? today : day;
}
