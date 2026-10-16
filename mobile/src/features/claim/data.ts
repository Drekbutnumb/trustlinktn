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
export function readDraft(
  data: Record<string, unknown> | null | undefined,
  verifiedStore: boolean,
): DraftFields {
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
  else if (digits.startsWith(TUNISIA) && (plus || digits.length > NATIONAL_LENGTH))
    national = digits.slice(3);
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
  /** The file's name ("" for a proof restored from a draft: the account does not keep it). */
  name: string;
  mime: string;
  /** The zones the automatic check proposed, or the ones masked (0..1 of the picture). */
  boxes: Box[];
  /** The picture: on the phone, or a short-lived link for a proof restored from a draft. */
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

/**
 * A draft's evidence back as proofs (`MyClaimDraftOut.evidence`). The picture and the masks come
 * right after (`evidenceViewUrl`, `withMasks`): until then the tile shows the file's icon.
 */
export function proofFromEvidence(ev: { id: string; kind: string; mime: string }): Proof {
  return {
    id: ev.id,
    kind: ev.kind,
    image: ev.mime.startsWith("image/"),
    toMask: false,
    masked: false,
    name: "",
    mime: ev.mime,
    boxes: [],
    uri: null,
  };
}

/** A restored proof whose picture can be shown (an image the account still lets me open). */
export function needsPicture(ev: { mime: string; viewable?: boolean }): boolean {
  return ev.mime.startsWith("image/") && ev.viewable !== false;
}

/** What `GET /evidence/{id}/mask-suggestions` says of a proof (the parts the phone uses). */
export interface MaskState {
  /** The zones I masked myself (`POST /evidence/{id}/reporter-masks`). */
  boxes: Box[];
  /** The zones the automatic check proposes. */
  suggestions: Box[];
  processing_status: string;
}

const box = ({ x, y, w, h }: Box): Box => ({ x, y, w, h });

/**
 * A proof with its masks as the account keeps them: masked when I masked zones on it (they are
 * shown filled), else the zones the automatic check proposes (to mask), else unchanged.
 */
export function withMasks(proof: Proof, s: MaskState | null): Proof {
  if (!s) return proof;
  if (s.boxes.length > 0) {
    return { ...proof, toMask: true, masked: true, boxes: s.boxes.map(box) };
  }
  if (s.suggestions.length > 0) {
    return { ...proof, toMask: true, masked: false, boxes: s.suggestions.map(box) };
  }
  return proof;
}

/** The file is still being read: ask for the proposed zones again a moment later. */
export function masksPending(s: MaskState | null): boolean {
  return (
    s !== null &&
    s.boxes.length === 0 &&
    s.suggestions.length === 0 &&
    (s.processing_status === "pending" || s.processing_status === "processing")
  );
}

/* ---------------------------------------------------------------- dates */

/** Today as the website counts it (`new Date().toISOString().slice(0, 10)`). */
export function isoToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Days as `YYYY-MM-DD` (the date sheet's): the kit's calendar, kept here for the claim's rules. */
export { addDays, dayDate, monthGrid, shiftMonth } from "@/components/ui/calendar";
