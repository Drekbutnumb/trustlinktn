/**
 * The phone's small pure rules for the dispute thread (tested in `__tests__/logic.test.ts`). The
 * website's rules are shared whole (`web/rules.ts`: next step, deadline line, counts); these are
 * the bits the website keeps inside its components (composer kind, kicker, the wait line) plus what
 * only the phone needs (token alpha, absolute image links, the footer's action).
 */
import type { PickedAsset } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import type { ThemeColors } from "@/theme";

import { LOOKUP_KEY, MIN_TEXT, PROOF_TYPES, STATUS_TOKEN, type LookupList } from "./data";
import type { EntryType } from "./web/api";
import { originalsWaitForReview, type NextPlan } from "./web/rules";
import type { Side, ThreadView, Turn, Viewer } from "./web/types";

/** What the reader writes now (website `ComposerKind`). */
export type ComposerKind = "reply" | "add" | "proof";

/** A claim's uuid (the parties' link) or a public case number (`TL-2026-0143`). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isClaimId = (id: string): boolean => UUID.test(id);

/**
 * A theme colour with an alpha (the website's `color-mix(in srgb, X n%, transparent)`): `#rrggbb`
 * gets an alpha byte, `rgb(a)()` gets its alpha replaced; anything else is returned as it is.
 */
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

/** Days and hours left before a deadline (the band's clock "2 j 20 h"); null when past or none. */
export function countdownParts(until: string | null, now: number): { d: number; h: number } | null {
  if (!until) return null;
  const ms = new Date(until).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const hours = Math.floor(ms / 3_600_000);
  return { d: Math.floor(hours / 24), h: hours % 24 };
}

/** A relative link of the API (a masked public proof) made absolute for the phone. */
export function absoluteSrc(src: string | null, origin: string): string | null {
  if (!src) return null;
  return src.startsWith("/") ? `${origin.replace(/\/+$/, "")}${src}` : src;
}

/** The reader's side as a party (null: not a party, or a party on the public view). */
export function partyOf(viewer: Viewer): boolean {
  return viewer === "reporter" || viewer === "store";
}

/**
 * The composer that sits at the end of the thread without asking (website `composerKind`): the
 * requested proof, or the reader's turn. An addition opens only from its own button.
 */
export function inlineComposerKind(
  view: Pick<ThreadView, "ending" | "turn">,
  plan: Pick<NextPlan, "cta">,
  side: Side | null,
): ComposerKind | null {
  if (side === null || view.ending) return null;
  if (plan.cta === "proof") return "proof";
  return view.turn?.canWrite ? "reply" : null;
}

/** The composer a next-step button opens (null: the appeal, or nothing to write). */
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

/** The entry type an entry is posted as (website `entryType`): an addition is a correction. */
export function entryTypeFor(
  kind: ComposerKind,
  allowed: readonly string[] | null | undefined,
): EntryType {
  if (kind === "add") return "correction";
  return ((allowed ?? []).find((x) => x !== "correction") as EntryType | undefined) ?? "response";
}

/** The composer's kicker (`dispute.composer.k.*`). */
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

/** The composer's words key for its aria / placeholder / sheet title (`seller`, `buyer`, `add`, `proof`). */
export function composerVoice(
  kind: ComposerKind,
  side: Side,
): "seller" | "buyer" | "add" | "proof" {
  return kind === "reply" ? side : kind;
}

/** The composer's main button (`dispute.composer.cta.*`): the preview first, then publishing. */
export function ctaKey(
  kind: ComposerKind,
  side: Side,
  previewed: boolean,
): "preview" | "add" | "proof" | "answer" | "reply" {
  if (!previewed) return "preview";
  if (kind === "add" || kind === "proof") return kind;
  return side === "seller" ? "answer" : "reply";
}

/** What still misses before the preview (`dispute.composer.missing.*`); null when nothing does. */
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

/** An entry needs text and at least one proof, and no label word (website `ready`). */
export function canSend(text: string, proofs: number, labels: readonly string[]): boolean {
  return text.trim().length >= MIN_TEXT && proofs >= 1 && labels.length === 0;
}

/** A quick hint only (the server masks for real): a Tunisian phone number in the text. */
const PHONE_HINT = /(?:\+?216[\s.-]?)?\d{2}[\s.-]?\d{3}[\s.-]?\d{3}/g;

/** The numbers the composer says "sera masqué" about. */
export function numbersIn(text: string): string[] {
  return [...text.matchAll(PHONE_HINT)].map((m) => m[0].trim());
}

/**
 * Whether the thread ends on "waiting for the other side" (website `blocksTail`), and whether that
 * line needs its own TOUR 1 rule before it.
 */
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

/** The wait line's words (`dispute.thread.wait.*`): who is awaited, and what it means for the reader. */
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

/** The band's note under the card (`dispute.band.note.*`), null when there is none. */
export function bandNoteKey(
  view: Pick<ThreadView, "viewer" | "state">,
  asPublic: boolean,
):
  | "guest"
  | "asPublic"
  | "reporterPrivate"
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
    return view.state === "private" ? "reporterPrivate" : waiting ? "reporterWaiting" : "reporter";
  return waiting ? "storeWaiting" : "store";
}

/** The band's tag when there is no Originaux / Vue publique switch (`dispute.band.viewTag.*`). */
export function viewTagKey(
  view: Pick<ThreadView, "viewer" | "state">,
): "public" | "notYet" | "hidden" | "private" {
  const hidden = view.state === "private" && view.viewer !== "reporter";
  if (!partyOf(view.viewer)) return hidden ? "notYet" : "public";
  return hidden ? "hidden" : "private";
}

/** The band's and the thread's edge: red for a party's own view, else the status colour (website `edgeColor`). */
export function edgeToken(
  view: Pick<ThreadView, "viewer" | "status">,
  asPublic: boolean,
): keyof ThemeColors {
  return partyOf(view.viewer) && !asPublic ? "red" : STATUS_TOKEN[view.status];
}

/** The page's crumb under the title (`dispute.screen.crumb.*`). */
export function crumbKey(viewer: Viewer): "reporter" | "store" | "outside" {
  return viewer === "reporter" ? "reporter" : viewer === "store" ? "store" : "outside";
}

/**
 * The sticky action of the screen's footer, from the reader's next step: answer a settlement, or
 * the step's button (reply, answer, proof, add, appeal). Null: nothing for the reader to do now.
 */
export type FooterAction =
  | { kind: "deal"; outcome: string | null }
  | { kind: "cta"; cta: NonNullable<NextPlan["cta"]>; red: boolean };

export function footerAction(plan: NextPlan, canAnswerDeal: boolean): FooterAction | null {
  if (plan.key === "deal" && canAnswerDeal) return { kind: "deal", outcome: plan.outcome };
  if (plan.cta) return { kind: "cta", cta: plan.cta, red: plan.tone === "red" };
  return null;
}

/** A word of the database (`GET /reference` `names`) in the reader's language, or null. */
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

/** ISO date-times among a message's values (they are written as dates before the message reads them). */
export const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T/;

/** Signing in first, then back to `path` (the website's `signInHref`). */
export function signInNext(path: string): string {
  return `${ROUTES.signIn}?next=${encodeURIComponent(path)}`;
}

/** What the clipboard gives for an image (expo-clipboard `getImageAsync`: a `data:` URI and its size). */
export interface ClipboardShot {
  data: string;
  size: { width: number; height: number };
}

/**
 * A screenshot pasted from the clipboard as a picked proof (the website's Ctrl V in the composer):
 * only the proof types (website `proofFiles`); null for anything else. `n` numbers its file name.
 */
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

/**
 * Whether the composer offers "Coller la capture" on this platform. The upload reads the picked
 * file with `fetch(uri)`, and Android's networking cannot read a `data:` URI (a pasted image):
 * there the gallery and the camera stay the ways in.
 */
export function canPasteShots(os: string): boolean {
  return os !== "android";
}

/** The store's public level for the outside reader's card: the tier's words, or null (unknown code). */
export function levelWords(
  code: string | null,
  tiers: { has: (key: never) => boolean; (key: never): string },
): string | null {
  if (!code) return null;
  const key = `${code}.label` as never;
  return tiers.has(key) ? tiers(key) : null;
}
