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

export function aboutsFor(verifiedStore: boolean): About[] {
  return ABOUT_KINDS.filter((k) => !k.storeOnly || verifiedStore).map((k) => k.about);
}

export function allowedAbout(about: About, verifiedStore: boolean): About {
  return aboutsFor(verifiedStore).includes(about) ? about : "store";
}

export function aboutIcon(about: About): IconName {
  return ABOUT_KINDS.find((k) => k.about === about)?.icon ?? "storefront";
}

export function privateSetOf(about: About): PrivateSet {
  return about === "buyer" ? "buyer" : about === "company" ? "agent" : "number";
}

export function partyOf(about: About): "store" | "company" {
  return about === "company" ? "company" : "store";
}

export function noteKeyOf(about: About, companyTarget: CompanyTarget): About | "agent" {
  return about === "company" && companyTarget === "agent" ? "agent" : about;
}

export const TEXT_MAX = 2000;
export const TITLE_MAX = 120;

export const START_PARAMS = ["about", "direction", "order", "draft", "related", "proofs"] as const;

export type StepId = "who" | "story" | "proofs" | "review";
export const STEPS: readonly StepId[] = ["who", "story", "proofs", "review"];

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

export const ASK_STEP: Record<AskField, StepId> = {
  date: "story",
  amount: "story",
  story: "story",
  target: "who",
  carrier: "who",
  proofs: "proofs",
};

const state = (checks: Check[], key: CheckKey) => checks.find((c) => c.key === key)?.state;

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

interface TypeRef {
  direction: string;
  reporter_roles?: readonly string[] | null;
}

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

export function answerDays(typeDays: number | null | undefined, settingDays: unknown): number {
  if (typeof typeDays === "number") return typeDays;
  return typeof settingDays === "number" ? settingDays : 10;
}

export function sanitizeAmount(value: string): string {
  return value.replace(/[^\d.,]/g, "").replace(",", ".");
}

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

const two = (n: number) => String(n).padStart(2, "0");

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

export function completeTime(value: string): string {
  const s = sanitizeTime(value);
  if (!s) return "";
  const [h, m = "00"] = s.split(":");
  const mm = m.length === 1 ? `${m}0` : m;
  return `${two(Math.min(23, Number(h)))}:${two(Math.min(59, Number(mm)))}`;
}

export function hoursLeft(seconds: number | null | undefined): number | null {
  return typeof seconds === "number" ? Math.max(1, Math.ceil(seconds / 3600)) : null;
}

export function newDraftId(random?: () => number): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (!random && typeof c?.randomUUID === "function") return c.randomUUID();
  const next = random ?? Math.random;
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = Math.floor(next() * 16);
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export interface Proof extends ProofState {
  key: string;
  name: string;
  mime: string;
  status: "uploading" | "ready";
  ratio: number;
  uri: string | null;
  local: boolean;
  width?: number;
  height?: number;
  suggestions: SuggestedMask[];
  boxes: Box[];
  processing: string;
  looksLike?: string | null;
  kindKept?: boolean;
}

const box = ({ x, y, w, h }: Box): Box => ({ x, y, w, h });

export function stillReading(status: string): boolean {
  return status === "pending" || status === "processing";
}

export function withSuggestions(
  proof: Proof,
  s: {
    suggestions: SuggestedMask[];
    boxes: Box[];
    processing_status: string;
    looks_like?: string | null;
  },
): Proof {
  return {
    ...proof,
    suggestions: s.suggestions,
    boxes: s.boxes.map(box),
    processing: s.processing_status,
    looksLike: s.looks_like ?? null,
    toMask: s.suggestions.length > 0,
  };
}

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

export function needsPicture(ev: { mime: string; viewable?: boolean }): boolean {
  return ev.mime.startsWith("image/") && ev.viewable !== false;
}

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

export function kindOptions(kinds: readonly string[], own: string): string[] {
  return kinds.includes(own) ? [...kinds] : [own, ...kinds];
}

export function isoToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export { addDays, dayDate, monthGrid, shiftMonth } from "@/components/ui/calendar";

export const FACT_DAY = { day: "2-digit", month: "2-digit", year: "numeric" } as const;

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
