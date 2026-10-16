/**
 * The phone's claim flow, as data and pure helpers (tested in `__tests__/data.test.ts`). The
 * website's rules, lists and start are synced into `./web/` (`rules.ts`: the checklist, `canSend`,
 * the wanted proofs, the masks, the storyline, the daily limit; `data.ts`: who it is about, the
 * wallets, who sees what; `start.ts`: the address and the draft read back). This file only adds what
 * the phone needs around them: the four screens, which screen fixes which check, the proofs as the
 * phone keeps them, the hour of a storyline line, the date sheet's month.
 */
import type { IconName } from "@/components/ui";
import { dayDate } from "@/components/ui/calendar";

import type { SuggestedMask } from "./web/api";
import { ABOUT_KINDS, type AskField, type CompanyTarget, type PrivateSet } from "./web/data";
import {
  canSend,
  type About,
  type Box,
  type Check,
  type CheckKey,
  type ProofState,
} from "./web/rules";

/* ---------------------------------------------------------------- who */

/** Only a verified store reports a buyer (hard rule): the others never see the choice. */
export function aboutsFor(verifiedStore: boolean): About[] {
  return ABOUT_KINDS.filter((k) => !k.storeOnly || verifiedStore).map((k) => k.about);
}

/** Where the flow starts: an `?about=` the account may not use falls back to a store. */
export function allowedAbout(about: About, verifiedStore: boolean): About {
  return aboutsFor(verifiedStore).includes(about) ? about : "store";
}

/** The icon of each choice (the website's `ABOUT_KINDS`; the phone shows them as big rows). */
export function aboutIcon(about: About): IconName {
  return ABOUT_KINDS.find((k) => k.about === about)?.icon ?? "storefront";
}

/** "SIGNALEMENT PRIVÉ": which set of lines a private report shows (`claim.private.<set>`). */
export function privateSetOf(about: About): PrivateSet {
  return about === "buyer" ? "buyer" : about === "company" ? "agent" : "number";
}

/** How the public lines name the other side ("La boutique", "La société"). */
export function partyOf(about: About): "store" | "company" {
  return about === "company" ? "company" : "store";
}

/** The words of the target's note and fact (`claim.who.note.<key>`, `claim.who.fact.<key>`). */
export function noteKeyOf(about: About, companyTarget: CompanyTarget): About | "agent" {
  return about === "company" && companyTarget === "agent" ? "agent" : about;
}

/** The website's limits (claim window): the story and the title. */
export const TEXT_MAX = 2000;
export const TITLE_MAX = 120;

/**
 * The address the flow opens with: every key the website's `readStart` reads (`?about=`,
 * `?direction=`, `?order=`, `?draft=`, `?related=`, and `?proofs=`: a purchase of "Mes preuves"
 * whose files come in at once). A key missing here never reaches the flow.
 */
export const START_PARAMS = ["about", "direction", "order", "draft", "related", "proofs"] as const;

/* ---------------------------------------------------------------- the screens */

/** One screen per part of the website's window; the last one is part 4 with the card and the list. */
export type StepId = "who" | "story" | "proofs" | "review";
export const STEPS: readonly StepId[] = ["who", "story", "proofs", "review"];

/** Where a check of the list is fixed: tapping it on the last screen opens that screen. */
export const CHECK_STEP: Record<CheckKey, StepId> = {
  target: "who",
  story: "story",
  date: "story",
  facts: "story",
  required: "proofs",
  photo: "proofs",
  masking: "proofs",
  consent: "review",
};

/** Where a fact the helper could not find is filled in (the website focuses its field). */
export const ASK_STEP: Record<AskField, StepId> = {
  date: "story",
  amount: "story",
  story: "story",
  target: "who",
  carrier: "who",
  proofs: "proofs",
};

const state = (checks: Check[], key: CheckKey) => checks.find((c) => c.key === key)?.state;

/** A screen's tick, as the website's window marks its parts (the last one: ready to send). */
export function stepDone(step: StepId, checks: Check[]): boolean {
  switch (step) {
    case "who":
      return state(checks, "target") === "ok";
    case "story":
      return state(checks, "story") === "ok" && state(checks, "date") === "ok";
    case "proofs":
      return state(checks, "required") === "ok" && state(checks, "photo") === "ok";
    case "review":
      return canSend(checks);
  }
}

/* ---------------------------------------------------------------- what happened */

interface TypeRef {
  direction: string;
  reporter_roles?: readonly string[] | null;
}

/**
 * The claim types offered (the website's window): the direction's own and the "either" ones (not
 * for a delivery report); a delivery report keeps the types of the reporter's role.
 */
export function claimTypesFor<T extends TypeRef>(
  types: readonly T[],
  direction: string,
  reporterRole: "store" | "buyer",
): T[] {
  return types.filter(
    (ty) =>
      (ty.direction === direction || (ty.direction === "either" && direction !== "to_delivery")) &&
      (direction !== "to_delivery" ||
        !ty.reporter_roles ||
        ty.reporter_roles.includes(reporterRole)),
  );
}

/** The other side's days to answer: the type's, else the settings', else ten (the website's). */
export function answerDays(typeDays: number | null | undefined, settingDays: unknown): number {
  if (typeof typeDays === "number") return typeDays;
  return typeof settingDays === "number" ? settingDays : 10;
}

/** The amount box keeps digits and one decimal point (the website's filter). */
export function sanitizeAmount(value: string): string {
  return value.replace(/[^\d.,]/g, "").replace(",", ".");
}

/**
 * The text cut around the numbers it holds, each shown masked as the public reads it (the website's
 * `splitNumbers` of the claim window's side panel).
 */
export function splitNumbers(
  text: string,
  numbers: readonly string[],
): { text: string; masked: boolean }[] {
  if (!text) return [];
  const out: { text: string; masked: boolean }[] = [];
  let rest = text;
  while (rest) {
    let at = -1;
    let hit = "";
    for (const n of numbers) {
      const i = rest.indexOf(n);
      if (i >= 0 && (at < 0 || i < at)) {
        at = i;
        hit = n;
      }
    }
    if (at < 0) {
      out.push({ text: rest, masked: false });
      break;
    }
    if (at > 0) out.push({ text: rest.slice(0, at), masked: false });
    out.push({ text: hit, masked: true });
    rest = rest.slice(at + hit.length);
  }
  return out;
}

/* ---------------------------------------------------------------- the storyline */

const two = (n: number) => String(n).padStart(2, "0");

/**
 * The hour box of a storyline line while it is typed (the website's `<input type="time">`): digits
 * only, a colon after the hour ("930" → "09:30", "1430" → "14:30"), the minutes up to 59. An hour
 * that cannot have two digits (3 to 9, or above 23) is read as one.
 */
export function sanitizeTime(value: string): string {
  const d = value.replace(/\D/g, "");
  if (!d) return "";
  const single = Number(d[0]) > 2 || (d.length >= 2 && Number(d.slice(0, 2)) > 23);
  const from = single ? 1 : 2;
  const hh = single ? `0${d[0]}` : d.slice(0, 2);
  const mm = d.slice(from, from + 2);
  if (!mm) return single ? d[0] : hh;
  return `${hh}:${mm.length === 2 ? two(Math.min(59, Number(mm))) : mm}`;
}

/** The hour once the box is left: "9" → "09:00", "14" → "14:00", "14:3" → "14:30"; "" stays. */
export function completeTime(value: string): string {
  const s = sanitizeTime(value);
  if (!s) return "";
  const [h, m = "00"] = s.split(":");
  const mm = m.length === 1 ? `${m}0` : m;
  return `${two(Math.min(23, Number(h)))}:${two(Math.min(59, Number(mm)))}`;
}

/* ---------------------------------------------------------------- the daily limit */

/** "dans N heures" (`limit_resets_in_seconds`), at least one; null says "demain". */
export function hoursLeft(seconds: number | null | undefined): number | null {
  return typeof seconds === "number" ? Math.max(1, Math.ceil(seconds / 3600)) : null;
}

/* ---------------------------------------------------------------- the draft */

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

/* ---------------------------------------------------------------- proofs */

/** A proof of the flow: the website's `Proof` (useProofs) as the phone keeps it. */
export interface Proof extends ProofState {
  /** Local key (the evidence id changes when the kind is changed: the file is sent again). */
  key: string;
  /** The file's name ("" when a draft did not keep it: its kind names it). */
  name: string;
  mime: string;
  status: "uploading" | "ready";
  /** The upload's progress, 0..1. */
  ratio: number;
  /** The picture: the phone's own file, or a short-lived link for a proof restored from a draft. */
  uri: string | null;
  /** `uri` is the phone's own file (sent again as it is when the kind changes). */
  local: boolean;
  width?: number;
  height?: number;
  /** Zones the automatic check proposes (faces, lines with a number). */
  suggestions: SuggestedMask[];
  /** The zones the reporter keeps hidden (saved on the evidence). */
  boxes: Box[];
  processing: string;
}

const box = ({ x, y, w, h }: Box): Box => ({ x, y, w, h });

/** The file is still being read: the proposed zones may come a moment later. */
export function stillReading(status: string): boolean {
  return status === "pending" || status === "processing";
}

/** What `GET /evidence/{id}/mask-suggestions` says of a proof, put on it (the website's watch). */
export function withSuggestions(
  proof: Proof,
  s: { suggestions: SuggestedMask[]; boxes: Box[]; processing_status: string },
): Proof {
  return {
    ...proof,
    suggestions: s.suggestions,
    boxes: s.boxes.map(box),
    processing: s.processing_status,
    toMask: s.suggestions.length > 0,
  };
}

/** A draft's evidence back as proofs: their names and the masking already done (`reviewed`). */
export function proofsFromDraft(
  evidence: readonly { id: string; kind: string; mime: string; processing_status: string }[],
  names: Record<string, string>,
  reviewed: readonly string[],
): Proof[] {
  return evidence.map((ev) => ({
    key: ev.id,
    id: ev.id,
    kind: ev.kind,
    name: names[ev.id] ?? "",
    mime: ev.mime,
    image: ev.mime.startsWith("image/"),
    toMask: false,
    masked: reviewed.includes(ev.id),
    status: "ready",
    ratio: 1,
    uri: null,
    local: false,
    suggestions: [],
    boxes: [],
    processing: ev.processing_status,
  }));
}

/** A restored proof whose picture can be shown again (an image the account still lets me open). */
export function needsPicture(ev: { mime: string; viewable?: boolean }): boolean {
  return ev.mime.startsWith("image/") && ev.viewable !== false;
}

/** The line under a proof (the website's card): its upload, its masking, or its reading. */
export type ProofStatus =
  | { key: "sending" }
  | { key: "maskedN"; n: number }
  | { key: "toMaskN"; n: number }
  | { key: "reading" }
  | { key: "nothing" };

export function proofStatus(p: Proof): ProofStatus | null {
  if (!p.image) return null;
  if (p.status === "uploading") return { key: "sending" };
  if (p.masked) return { key: "maskedN", n: p.boxes.length };
  if (p.suggestions.length > 0) return { key: "toMaskN", n: p.suggestions.length };
  if (stillReading(p.processing)) return { key: "reading" };
  return { key: "nothing" };
}

/** The kinds a proof's picker offers: every active kind, its own first when it is not one. */
export function kindOptions(kinds: readonly string[], own: string): string[] {
  return kinds.includes(own) ? [...kinds] : [own, ...kinds];
}

/* ---------------------------------------------------------------- dates */

/** Today as the website counts it (`new Date().toISOString().slice(0, 10)`). */
export function isoToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Days as `YYYY-MM-DD` (the date sheet's): the kit's calendar, kept here for the claim's rules. */
export { addDays, dayDate, monthGrid, shiftMonth } from "@/components/ui/calendar";

/* ---------------------------------------------------------------- the public card */

/** A day of the public card as the dispute's facts show it (15/10/2026). */
export const FACT_DAY = { day: "2-digit", month: "2-digit", year: "numeric" } as const;

/**
 * The facts of the card as the public will read it (step 4): the amount, the day (formatted, never
 * the stored `YYYY-MM-DD`), the type; only those given.
 */
export function previewFacts(
  given: { amount: string; incidentDate: string; typeName: string | null },
  words: {
    amount: string;
    date: string;
    type: string;
    amountValue: (amount: string) => string;
    day: (date: Date) => string;
  },
): { k: string; v: string }[] {
  const { amount, incidentDate, typeName } = given;
  return [
    amount ? { k: words.amount, v: words.amountValue(amount) } : null,
    incidentDate ? { k: words.date, v: words.day(dayDate(incidentDate)) } : null,
    typeName ? { k: words.type, v: typeName } : null,
  ].filter((f): f is { k: string; v: string } => f !== null);
}
