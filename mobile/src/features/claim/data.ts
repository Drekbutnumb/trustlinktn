/**
 * The phone's claim flow, as data and pure helpers (tested in `__tests__/data.test.ts`). The rules
 * themselves (the checklist "Avant l'envoi", `canSend`, the direction, the numbers to mask) are the
 * website's, synced into `./web/rules.ts`; this file only adds what the phone needs around them:
 * the four screens, which screen fixes which check, the draft's fields, the date sheet's month.
 */
import type { IconName } from "@/components/ui";

import type { About, Check, CheckKey, ProofState } from "./web/rules";

/** Who the claim is about, in the website's order (`ABOUT` of the claim window). */
export const ABOUT: readonly About[] = ["store", "number", "company", "buyer"];

/** Only a verified store reports a buyer (hard rule): the others never see the choice. */
export function aboutsFor(verifiedStore: boolean): About[] {
  return ABOUT.filter((a) => a !== "buyer" || verifiedStore);
}

/** The icon of each choice (the phone shows them as big rows). */
export const ABOUT_ICON: Record<About, IconName> = {
  store: "storefront",
  number: "phone",
  company: "truck",
  buyer: "user",
};

/** A store or a delivery company gets a public (masked) thread; the others stay private. */
export function isPublicAbout(about: About): boolean {
  return about === "store" || about === "company";
}

/** The website's limits (claim window): the story and the title. */
export const TEXT_MAX = 2000;
export const TITLE_MAX = 120;

/** One screen per step of the website's window, then the review (preview + checklist). */
export type StepId = "who" | "story" | "proofs" | "review";
export const STEPS: readonly StepId[] = ["who", "story", "proofs", "review"];

/** Where a check of the list is fixed: tapping it on the review opens that screen. */
export const CHECK_STEP: Record<CheckKey, StepId> = {
  target: "who",
  story: "story",
  date: "story",
  facts: "story",
  required: "proofs",
  photo: "proofs",
  masking: "proofs",
};

const state = (checks: Check[], key: CheckKey) => checks.find((c) => c.key === key)?.state;

/** A step's tick, as the website's window marks its sections (the review: ready to send). */
export function stepDone(step: StepId, checks: Check[]): boolean {
  switch (step) {
    case "who":
      return state(checks, "target") === "ok";
    case "story":
      return state(checks, "story") === "ok" && state(checks, "date") === "ok";
    case "proofs":
      return state(checks, "photo") === "ok";
    case "review":
      return checks.every((c) => c.state === "ok" || c.key === "masking");
  }
}

/* ---------------------------------------------------------------- the draft */

/** What the website keeps in a draft's `data` (`PUT /me/claim-drafts/{id}`). */
export interface DraftFields {
  about: About;
  title: string;
  text: string;
  incidentDate: string;
  amount: string;
  targetInput: string;
}

export function draftData(f: DraftFields): Record<string, string> {
  return {
    about: f.about,
    title: f.title,
    text: f.text,
    incidentDate: f.incidentDate,
    amount: f.amount,
    targetInput: f.targetInput,
  };
}

/** A saved draft back into the fields (unknown or forbidden values fall back like the website). */
export function readDraft(data: Record<string, unknown> | null | undefined, verifiedStore: boolean): DraftFields {
  const s = (k: string) => (typeof data?.[k] === "string" ? (data[k] as string) : "");
  const about = s("about") as About;
  return {
    about: aboutsFor(verifiedStore).includes(about) ? about : "store",
    title: s("title").slice(0, TITLE_MAX),
    text: s("text").slice(0, TEXT_MAX),
    incidentDate: /^\d{4}-\d{2}-\d{2}$/.test(s("incidentDate")) ? s("incidentDate") : "",
    amount: sanitizeAmount(s("amount")),
    targetInput: s("targetInput"),
  };
}

/** A new draft's id (the website: `crypto.randomUUID()`; not every phone runtime has it). */
export function newDraftId(random?: () => number): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (!random && typeof c?.randomUUID === "function") return c.randomUUID();
  const next = random ?? Math.random;
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = Math.floor(next() * 16);
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/* ---------------------------------------------------------------- fields */

/** The amount box keeps digits and one decimal point (the website's filter). */
export function sanitizeAmount(value: string): string {
  return value.replace(/[^\d.,]/g, "").replace(",", ".");
}

/** The public preview's story: the numbers found are shown as `•••`. */
export function maskNumbers(text: string, numbers: readonly string[]): string {
  return numbers.reduce((acc, n) => acc.split(n).join("•••"), text);
}

const TUNISIA = "216";
const NATIONAL_LENGTH = 8;

/**
 * A complete Tunisian number (eight digits, `+216` / `00216` optional), as the website's
 * `parseTunisianPhone` (frontend/src/lib/scan/detect.ts: not shared with the phone yet).
 */
export function parsePhone(raw: string): { e164: string; display: string } | null {
  const text = raw.trim();
  if (!/^[\d\s+().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  const plus = text.startsWith("+");
  let national: string | null;
  if (digits.startsWith(`00${TUNISIA}`)) national = digits.slice(5);
  else if (digits.startsWith("0")) national = null;
  else if (digits.startsWith(TUNISIA) && (plus || digits.length > NATIONAL_LENGTH)) national = digits.slice(3);
  else national = plus ? null : digits;
  if (national === null || national.length !== NATIONAL_LENGTH) return null;
  return {
    e164: `+${TUNISIA}${national}`,
    display: `+${TUNISIA} ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5)}`,
  };
}

/* ---------------------------------------------------------------- proofs */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A proof of the flow: the website's `ProofState` + what the phone shows of it. */
export interface Proof extends ProofState {
  name: string;
  mime: string;
  /** The zones the automatic check proposed (0..1 of the picture). */
  boxes: Box[];
  /** The picture on the phone (a proof restored from a draft has none). */
  uri: string | null;
  width?: number;
  height?: number;
}

/** A file on its way up: a thumbnail with its progress. */
export interface Pending {
  key: string;
  uri: string;
  name: string;
  image: boolean;
  ratio: number;
}

/** The kind the website gives a file it uploads from the claim window. */
export function evidenceKindFor(mime: string): string {
  return mime.startsWith("image/") ? "chat_screenshot" : "other";
}

/** A draft's evidence back as proofs (`MyClaimDraftOut.evidence`). */
export function proofFromEvidence(ev: { id: string; kind: string; mime: string }, index: number): Proof {
  return {
    id: ev.id,
    kind: ev.kind,
    image: ev.mime.startsWith("image/"),
    toMask: false,
    masked: false,
    name: `P${index + 1}`,
    mime: ev.mime,
    boxes: [],
    uri: null,
  };
}

/* ---------------------------------------------------------------- dates */

/** Today as the website counts it (`new Date().toISOString().slice(0, 10)`). */
export function isoToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** A day as a Date at noon UTC, so it formats as the same day in Tunis. */
export function dayDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** The days of a month for the date sheet, weeks starting on Monday, blanks as `null`. */
export function monthGrid(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d += 1) {
    cells.push(new Date(Date.UTC(year, month, d)).toISOString().slice(0, 10));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** The month before or after (`{ year, month }`, month 0..11). */
export function shiftMonth(year: number, month: number, by: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month + by, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}
