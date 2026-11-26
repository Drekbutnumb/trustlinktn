import type { PickedAsset } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import type { ThemeColors } from "@/theme";

import { LOOKUP_KEY, MIN_TEXT, PROOF_TYPES, STATUS_TOKEN, type LookupList } from "./data";
import type { EntryType } from "./web/api";
import {
  entryTypeFor as sharedEntryTypeFor,
  originalsWaitForReview,
  type NextPlan,
} from "./web/rules";
import type { Side, ThreadView, Turn, Viewer } from "./web/types";

export type ComposerKind = "reply" | "add" | "proof";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isClaimId = (id: string): boolean => UUID.test(id);

export function withAlpha(color: string, alpha: number): string {
  const a = Math.min(1, Math.max(0, alpha));
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    return `#${hex[1]}${Math.round(a * 255)
      .toString(16)
      .padStart(2, "0")}`;
  }
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color);
  if (short)
    return withAlpha(`#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`, a);
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*[\d.]+)?\s*\)$/i.exec(
    color,
  );
  if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${a})`;
  return color;
}

export function countdownParts(until: string | null, now: number): { d: number; h: number } | null {
  if (!until) return null;
  const ms = new Date(until).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const hours = Math.floor(ms / 3_600_000);
  return { d: Math.floor(hours / 24), h: hours % 24 };
}

export function absoluteSrc(src: string | null, origin: string): string | null {
  if (!src) return null;
  return src.startsWith("/") ? `${origin.replace(/\/+$/, "")}${src}` : src;
}

export function partyOf(viewer: Viewer): boolean {
  return viewer === "reporter" || viewer === "store";
}

export function inlineComposerKind(
  view: Pick<ThreadView, "ending" | "turn">,
  plan: Pick<NextPlan, "cta">,
  side: Side | null,
): ComposerKind | null {
  if (side === null || view.ending) return null;
  if (plan.cta === "proof") return "proof";
  return view.turn?.canWrite ? "reply" : null;
}

export function composerForCta(cta: NextPlan["cta"]): ComposerKind | null {
  switch (cta) {
    case "proof":
      return "proof";
    case "reply":
    case "answer":
      return "reply";
    case "add":
      return "add";
    default:
      return null;
  }
}

export function entryTypeFor(
  kind: ComposerKind,
  allowed: readonly string[] | null | undefined,
): EntryType {
  return sharedEntryTypeFor(kind, allowed) as EntryType;
}

export function kickerKey(
  kind: ComposerKind,
  side: Side,
  late: boolean,
): "add" | "proof" | "late" | "answer" | "reply" {
  if (kind === "add") return "add";
  if (kind === "proof") return "proof";
  if (late && side === "seller") return "late";
  return side === "seller" ? "answer" : "reply";
}

export function composerVoice(
  kind: ComposerKind,
  side: Side,
): "seller" | "buyer" | "add" | "proof" {
  return kind === "reply" ? side : kind;
}

export function ctaKey(
  kind: ComposerKind,
  side: Side,
  previewed: boolean,
): "preview" | "add" | "proof" | "answer" | "reply" {
  if (!previewed) return "preview";
  if (kind === "add" || kind === "proof") return kind;
  return side === "seller" ? "answer" : "reply";
}

export function missingKey(
  text: string,
  proofs: number,
  labels: readonly string[],
): "both" | "text" | "proof" | null {
  if (labels.length > 0) return null;
  const short = text.trim().length < MIN_TEXT;
  if (short && proofs < 1) return "both";
  if (short) return "text";
  if (proofs < 1) return "proof";
  return null;
}

export function canSend(text: string, proofs: number, labels: readonly string[]): boolean {
  return text.trim().length >= MIN_TEXT && proofs >= 1 && labels.length === 0;
}

const PHONE_HINT = /(?:\+?216[\s.-]?)?\d{2}[\s.-]?\d{3}[\s.-]?\d{3}/g;

export function numbersIn(text: string): string[] {
  return [...text.matchAll(PHONE_HINT)].map((m) => m[0].trim());
}

export function waitTail(
  view: Pick<ThreadView, "turn" | "ending" | "state" | "status" | "viewer" | "blocks">,
  composerShown: boolean,
): { rule: boolean } | null {
  const turn = view.turn;
  if (composerShown || view.ending || !turn?.awaited || turn.canWrite) return null;
  if (view.state === "private" || view.status === "unanswered") return null;
  if (view.viewer === "reporter" && turn.awaited === "buyer") return null;
  if (view.viewer === "store" && turn.awaited === "seller") return null;
  if (view.blocks.some((b) => b.type === "proposal" && b.proposal.state === "open")) return null;
  return { rule: !view.blocks.some((b) => b.type === "rule" && b.label === "turn") };
}

export function waitWords(
  view: Pick<ThreadView, "viewer" | "target">,
  turn: Pick<Turn, "awaited">,
): { who: "buyer" | "store" | "company"; text: "reporter" | "public" | "store" | "buyerPublic" } {
  const seller = turn.awaited === "seller";
  const who = !seller ? "buyer" : view.target?.kind === "company" ? "company" : "store";
  const text = seller
    ? view.viewer === "reporter"
      ? "reporter"
      : "public"
    : view.viewer === "store"
      ? "store"
      : "buyerPublic";
  return { who, text };
}

export function bandNoteKey(
  view: Pick<ThreadView, "viewer" | "state"> & Partial<Pick<ThreadView, "ending">>,
  asPublic: boolean,
):
  | "guest"
  | "asPublic"
  | "reporterPrivate"
  | "reporterDecided"
  | "reporter"
  | "reporterWaiting"
  | "store"
  | "storeWaiting"
  | null {
  const hidden = view.state === "private" && view.viewer !== "reporter";
  if (view.viewer === "guest") return "guest";
  if (!partyOf(view.viewer) || hidden) return null;
  if (asPublic) return "asPublic";
  const waiting = originalsWaitForReview(view);
  if (view.viewer === "reporter")
    return view.state === "private"
      ? view.ending
        ? "reporterDecided"
        : "reporterPrivate"
      : waiting
        ? "reporterWaiting"
        : "reporter";
  return waiting ? "storeWaiting" : "store";
}

export function viewTagKey(
  view: Pick<ThreadView, "viewer" | "state">,
): "public" | "notYet" | "hidden" | "private" {
  const hidden = view.state === "private" && view.viewer !== "reporter";
  if (!partyOf(view.viewer)) return hidden ? "notYet" : "public";
  return hidden ? "hidden" : "private";
}

export function edgeToken(
  view: Pick<ThreadView, "viewer" | "status">,
  asPublic: boolean,
): keyof ThemeColors {
  return partyOf(view.viewer) && !asPublic ? "red" : STATUS_TOKEN[view.status];
}

export function crumbKey(viewer: Viewer): "reporter" | "store" | "outside" {
  return viewer === "reporter" ? "reporter" : viewer === "store" ? "store" : "outside";
}

export type FooterAction =
  | { kind: "deal"; outcome: string | null }
  | { kind: "cta"; cta: NonNullable<NextPlan["cta"]>; red: boolean };

export function footerAction(plan: NextPlan, canAnswerDeal: boolean): FooterAction | null {
  if (plan.key === "deal" && canAnswerDeal) return { kind: "deal", outcome: plan.outcome };
  if (plan.cta) return { kind: "cta", cta: plan.cta, red: plan.tone === "red" };
  return null;
}

export function lookupName(
  ref: { names?: unknown } | null | undefined,
  list: LookupList,
  code: string | null | undefined,
  locale: string,
): string | null {
  if (!code || !ref?.names) return null;
  const names = ref.names as Record<
    string,
    Record<string, Record<string, string | null | undefined> | null> | undefined
  >;
  const word = names[LOOKUP_KEY[list]]?.[code]?.[locale];
  return typeof word === "string" && word.trim() ? word : null;
}

export const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T/;

export function signInNext(path: string): string {
  return `${ROUTES.signIn}?next=${encodeURIComponent(path)}`;
}

export interface ClipboardShot {
  data: string;
  size: { width: number; height: number };
}

export function pastedAsset(shot: ClipboardShot, n: number): PickedAsset | null {
  const mime = /^data:([^;,]+)[;,]/i.exec(shot.data)?.[1]?.toLowerCase() ?? "";
  if (!(PROOF_TYPES as readonly string[]).includes(mime) || !mime.startsWith("image/")) return null;
  const ext = mime === "image/jpeg" ? "jpg" : mime.slice("image/".length);
  return {
    uri: shot.data,
    width: shot.size.width,
    height: shot.size.height,
    type: "image",
    mimeType: mime,
    fileName: `capture-${n}.${ext}`,
  };
}

export function canPasteShots(os: string): boolean {
  return os !== "android";
}

export function levelWords(
  code: string | null,
  tiers: { has: (key: never) => boolean; (key: never): string },
): string | null {
  if (!code) return null;
  const key = `${code}.label` as never;
  return tiers.has(key) ? tiers(key) : null;
}
