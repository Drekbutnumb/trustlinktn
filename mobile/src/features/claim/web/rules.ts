// SYNCED FROM frontend/src/features/claim/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The claim window's rules (pure, tested in `__tests__/rules.test.ts`): what the checklist "Avant
 * l'envoi" says, whether the claim can be sent, which proofs are asked for, and what a masking or
 * a storyline sends. The server decides for real; these only guide.
 */

import type { CompanyTarget } from "./data";

export type About = "store" | "number" | "company" | "buyer";

export interface ProofState {
  id: string;
  kind: string;
  image: boolean;
  /** The automatic check found something personal to mask (a number, a face). */
  toMask: boolean;
  /** The reporter went through the masking (drew or accepted masks, then "Terminé"). */
  masked: boolean;
}

export interface ClaimDraftState {
  about: About;
  /** The target is recognised (a store link, a number, a company picked). */
  targetOk: boolean;
  title: string;
  text: string;
  incidentDate: string;
  /** Label words the helper or the filters found ("arnaqueur"…). */
  labels: string[];
  /** Evidence kinds the chosen type asks for (groups: one of each group). */
  required: string[][];
  proofs: ProofState[];
  minPhotos: number;
  /** "J'ai compris qui verra quoi" (part 4): sending waits for it. */
  consent: boolean;
}

export type CheckKey =
  "target" | "story" | "date" | "facts" | "required" | "photo" | "masking" | "consent";

export interface Check {
  key: CheckKey;
  state: "ok" | "todo" | "warn";
  /** For "masking": how many captures still show something personal. */
  n?: number;
}

const TITLE_MIN = 8;
const TEXT_MIN = 30;

/**
 * "Avant l'envoi": the drawing's checks, in its order (the photo rule is a hard rule). A check
 * about something not there yet stays open: no tick for "des faits" before a word is written, nor
 * for the proofs and their masking before a proof is added.
 */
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
    // Masking never blocks: a moderator checks it before anything is public.
    { key: "masking", state: unmasked > 0 ? "warn" : anyProof ? "ok" : "todo", n: unmasked },
    { key: "consent", state: s.consent ? "ok" : "todo" },
  ];
}

/** Ready to send: every check is ok, or only warns about masking (a moderator does it). */
export function canSend(checks: Check[]): boolean {
  return checks.every((c) => c.state === "ok" || c.key === "masking");
}

/** The API's direction for who the claim is about. */
export function directionOf(about: About): "buyer_to_seller" | "seller_to_buyer" | "to_delivery" {
  return about === "company"
    ? "to_delivery"
    : about === "buyer"
      ? "seller_to_buyer"
      : "buyer_to_seller";
}

/** Who a pre-filled claim (`ClaimDraftOut.direction`, `?direction=`) is about. */
export function aboutOf(direction: string | null | undefined): About | null {
  if (direction === "to_delivery") return "company";
  if (direction === "seller_to_buyer") return "buyer";
  if (direction === "buyer_to_seller") return "store";
  return null;
}

/**
 * A report that is never public (hard rule): a number or a wallet, a buyer, a delivery agent.
 * Stores and delivery companies are public disputes, masked.
 */
export function isPrivateTarget(about: About, companyTarget: CompanyTarget): boolean {
  return (
    about === "number" || about === "buyer" || (about === "company" && companyTarget === "agent")
  );
}

/** A Tunisian number in a story (a hint only: the server masks for real). */
const PHONE = /(?:\+?216[\s.-]?)?\b[2-9]\d[\s.-]?\d{3}[\s.-]?\d{3}\b/g;

export function numbersIn(text: string): string[] {
  return Array.from(new Set(text.match(PHONE) ?? [])).slice(0, 4);
}

/** A number as the window names it: never in full ("•• ••• 107"), as drawn. */
export function maskNational(national: string): string {
  return `•• ••• ${national.slice(-3)}`;
}

/* ------------------------------------------------------------------ */
/* Proofs                                                              */
/* ------------------------------------------------------------------ */

/** One line of "CE QUI EST DEMANDÉ": kinds that answer it (any one), asked for or advised. */
export interface WantedRow {
  kinds: string[];
  required: boolean;
  ok: boolean;
}

/**
 * The picked type's groups (`required_evidence`, each "requis"), then the advised kinds no group
 * already asks for ("recommandé"). A row is ticked once one of its kinds is among the proofs.
 */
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

/** The kind of a row a file is sent as: a video goes to the row's video kind when it has one. */
export function kindForFile(kinds: readonly string[], mime: string): string {
  const video = mime.startsWith("video/");
  return (
    kinds.find((k) => k.includes("video") === video) ??
    kinds.find((k) => !k.includes("video")) ??
    kinds[0] ??
    "other"
  );
}

/** Why a file was not added: its format, its size (with the cap, in MB), or anything else. */
export interface Refusal {
  reason: "format" | "size" | "other";
  maxMb?: number;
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

/* ------------------------------------------------------------------ */
/* Masking                                                             */
/* ------------------------------------------------------------------ */

/** A zone as shares of the image (0..1): top left corner, then size. */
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

/**
 * The saved masks (`boxes` of `GET /evidence/{id}/mask-suggestions`) read back against the
 * proposed zones: which proposals are hidden, and the zones drawn by hand.
 */
export function readMasks(saved: readonly Box[], suggestions: readonly Box[]) {
  const hidden = suggestions.map((s) => saved.some((b) => sameBox(b, s)));
  const drawn = saved.filter((b) => !suggestions.some((s) => sameBox(b, s)));
  return { hidden, drawn: drawn.map((b) => ({ ...b })) };
}

/** What "Terminé" sends (`POST /evidence/{id}/reporter-masks`): hidden proposals + drawn zones. */
export function masksToSave(
  suggestions: readonly Box[],
  hidden: readonly boolean[],
  drawn: readonly Box[],
): Box[] {
  const pick = (b: Box) => ({ x: b.x, y: b.y, w: b.w, h: b.h });
  return [...suggestions.filter((_, i) => hidden[i]).map(pick), ...drawn.map(pick)];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A zone drawn between two points (shares), kept inside the image; null when too small. */
export function boxBetween(ax: number, ay: number, bx: number, by: number, min = 0.01): Box | null {
  const x = clamp(Math.min(ax, bx), 0, 1);
  const y = clamp(Math.min(ay, by), 0, 1);
  const w = clamp(Math.max(ax, bx), 0, 1) - x;
  const h = clamp(Math.max(ay, by), 0, 1) - y;
  return w >= min && h >= min ? { x, y, w, h } : null;
}

/** A zone moved by (dx, dy) shares, kept inside the image. */
export function moveBox(b: Box, dx: number, dy: number): Box {
  return { ...b, x: clamp(b.x + dx, 0, 1 - b.w), y: clamp(b.y + dy, 0, 1 - b.h) };
}

/* ------------------------------------------------------------------ */
/* The storyline of a delivery report                                  */
/* ------------------------------------------------------------------ */

export interface StoryLine {
  date: string;
  time: string;
  text: string;
}

/** `ClaimIn.timeline`: the lines with a day and a text, to the minute (no hour = 00:00). */
export function timelineOf(lines: readonly StoryLine[]): { at: string; event: string }[] | null {
  const out = lines
    .filter((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.date) && l.text.trim())
    .map((l) => ({
      at: `${l.date}T${/^\d{2}:\d{2}$/.test(l.time) ? l.time : "00:00"}:00`,
      event: l.text.trim().slice(0, 300),
    }));
  return out.length > 0 ? out : null;
}

/* ------------------------------------------------------------------ */
/* The daily limit                                                     */
/* ------------------------------------------------------------------ */

/** "Limite du jour atteinte" (`GET /me/claims/counts`): sending waits for the next window. */
export function limitReached(counts: { filed_today: number; claims_per_user_per_day: number }) {
  return counts.claims_per_user_per_day > 0 && counts.filed_today >= counts.claims_per_user_per_day;
}

/** The incident day of an order (its last step, else the day it was placed), never in the future. */
export function orderDay(lastEventAt: string | null | undefined, createdAt: string, today: string) {
  const day = (lastEventAt ?? createdAt).slice(0, 10);
  return day > today ? today : day;
}
