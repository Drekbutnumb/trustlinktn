/**
 * "Vérifier" on the phone (website: frontend/src/features/verify, drawing verify-desktop): its lists
 * as data (a sample, a step or a section is one more item) and the pure rules of the screen.
 * Words live in the website's `verify` namespace; here only codes, icons and values.
 *
 * The website's own lists (`./web/data`: samples, steps, the proof of purchase, claim statuses...)
 * and its suggestion list (`./web/suggest`) are synced from frontend/src/features/verify
 * (`shared.json`, `pnpm sync`); the classifier is the synced `@/lib/scan`. What follows adapts them to
 * the phone, plus the few pure helpers the website keeps inside its components (`receiptKinds` of
 * ReceiptWindow.tsx, `whatsappShareHref` of ShareCard.tsx, the counts, photo and watermark lines).
 */
import type { StoreLookup, PhoneLookup, SideFacts } from "@/lib/api";
import { scanReportHref } from "@/lib/routes";
import { detect, parseTunisianPhone, type DetectedPlatform } from "@/lib/scan";

import {
  CLAIM_STATUSES,
  PRIVATE_ROWS,
  RECEIPT_CRITERIA,
  RECEIPT_ERRORS,
  RECEIPT_KINDS_FALLBACK,
  SUMMARY_CODES,
  type ReceiptCriterion,
} from "./web/data";

export {
  CLAIM_STATUSES,
  HOW,
  MARKS,
  PRIVATE_ROWS,
  RECEIPT_COMMENT_MAX,
  RECEIPT_CRITERIA,
  RECEIPT_ERRORS,
  RECEIPT_KINDS_FALLBACK,
  SAMPLES,
  SCAN_STEPS,
  SUMMARY_CODES,
  WATERMARK_REPEAT,
  type ReceiptCriterion,
} from "./web/data";
export {
  matchCarriers,
  recentStores,
  suggest,
  type CarrierName,
  type RecentStore,
  type Suggestion,
  type SuggestionGroup,
  type Suggestions,
} from "./web/suggest";

/** One step of the scan lights up every this many ms (the website's interval). */
export const SCAN_STEP_MS = 220;
/** The scan shows its steps at least this long, so the reader sees what is gathered. */
export const MIN_SCAN_MS = 900;
/** The suggestion list closes this long after the box loses the focus (a tap on a line lands first). */
export const SUGGEST_CLOSE_MS = 180;
/** "Lien copié" stays on the copy button this long. */
export const COPIED_MS = 1600;

export type SummaryCode = (typeof SUMMARY_CODES)[number];

export function isSummaryCode(code: string): code is SummaryCode {
  return (SUMMARY_CODES as readonly string[]).includes(code);
}

/** The changes "since your last check" the website words (`verify.report.change.<kind>`). */
export const CHANGE_KINDS = [
  "new_reports",
  "new_under_review",
  "answered",
  "settled",
  "new_orders",
  "tier_changed",
] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

export function isChangeKind(kind: string): kind is ChangeKind {
  return (CHANGE_KINDS as readonly string[]).includes(kind);
}

/** The timeline events the website words (`verify.report.timeline.<kind>`). */
export const TIMELINE_KINDS = [
  "first_seen",
  "owner_verified",
  "name_change",
  "first_report",
  "first_public_dispute",
  "resolved",
  "decided",
] as const;
export type TimelineKind = (typeof TIMELINE_KINDS)[number];

export function isTimelineKind(kind: string): kind is TimelineKind {
  return (TIMELINE_KINDS as readonly string[]).includes(kind);
}

/* ---------------------------------------------------------------- what the box holds */

/**
 * What a check of `raw` runs (the website's `run()`): nothing for an empty box, `words` for text
 * that is neither a link nor a number (words are not checked here), else a store or a number with
 * the value the API takes (a number in E.164).
 */
export type Target = { kind: "store" | "phone"; value: string };

export function targetOf(raw: string): Target | "words" | null {
  if (!raw.trim()) return null;
  const found = detect(raw, "buyer");
  if (!found || found.kind === "unknown") return "words";
  return { kind: found.kind === "phone" ? "phone" : "store", value: found.value };
}

/** What the box shows for text that was pasted (a number as `+216 XX XXX XXX`, else trimmed). */
export function pastedText(raw: string): string {
  const text = raw.trim();
  return parseTunisianPhone(text)?.display ?? text;
}

/** The "Détecté :" platform of the box (null for an empty box or plain words). */
export function detectedPlatform(raw: string): DetectedPlatform | null {
  const found = detect(raw, "buyer");
  return found && found.kind !== "unknown" ? found.platform : null;
}

/* ---------------------------------------------------------------- the scan strip */

/** The steps of the screen the strip reads (VerifyScreen's state, without the results' bodies). */
export type StripStep =
  | { step: "idle" | "words" | "signIn" | "error" }
  | { step: "scanning"; kind: "store" | "phone"; target: string }
  | { step: "store" | "unresolved"; input: string }
  | { step: "phone"; display: string };

/**
 * The strip over a report (website: "SCAN" / "RAPPORT PRIVÉ" / "RAPPORT ACHETEUR", what was
 * checked, "Nouveau scan"): `null` while nothing is scanned. A number's strip says "buyer report"
 * for a verified store. Word keys: `verify.strip.<title>`.
 */
export function stripOf(
  state: StripStep,
  verifiedStore: boolean,
): { title: "scan" | "private" | "buyer"; target: string } | null {
  if (state.step === "idle" || state.step === "words") return null;
  const phone =
    state.step === "phone" ||
    state.step === "signIn" ||
    (state.step === "scanning" && state.kind === "phone");
  const title = phone ? (verifiedStore ? "buyer" : "private") : "scan";
  const target =
    state.step === "store" || state.step === "unresolved"
      ? state.input
      : state.step === "scanning"
        ? state.target
        : state.step === "phone"
          ? state.display
          : "";
  return { title, target };
}

/**
 * The search folds into one bar (what was checked, "Nouveau scan") while a check runs and once its
 * answer shows, so the report starts near the top; an error keeps the whole box, to try again.
 */
export function searchFolded(step: StripStep["step"]): boolean {
  return (
    step === "scanning" ||
    step === "store" ||
    step === "phone" ||
    step === "signIn" ||
    step === "unresolved"
  );
}

/** The bar's text when nothing measured it yet (a 375 px phone). */
export const BAR_MAX = 22;
/** JetBrains Mono's advance: 0.6 of the font size, so a width says how many letters fit. */
export const MONO_ADVANCE = 0.6;

/** How many mono letters of `size` px fit in `width` px (at least 8). */
export function monoFit(width: number, size: number): number {
  if (!(width > 0) || !(size > 0)) return BAR_MAX;
  return Math.max(8, Math.floor(width / (size * MONO_ADVANCE)));
}

/**
 * What was checked, on the folded bar: without `https://`, `www.` and the last `/`, cut in the
 * middle when longer than `max` ("instagram.c…store.demo": both the site and the page stay).
 */
export function barText(value: string, max: number = BAR_MAX): string {
  const text = value
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/+$/, "");
  if (text.length <= max) return text;
  const keep = Math.max(2, max - 1);
  const head = Math.ceil(keep / 2);
  return `${text.slice(0, head)}…${text.slice(text.length - (keep - head))}`;
}

/** The bar's icon (the icon table has no brand marks): a number, a store's page, another link. */
export function barIcon(platform: DetectedPlatform | null): "phone" | "storefront" | "link" {
  if (platform === "phone") return "phone";
  if (!platform || platform === "link") return "link";
  return "storefront";
}

/* ---------------------------------------------------------------- the report */

/** The counts every part of a store's report reads (never one score). */
export function reportCounts(result: StoreLookup) {
  const side = result.claims_by_buyers;
  return {
    reviewed: side.reviewed_total,
    under: side.under_review + side.under_final_review,
    answered: result.store?.answered ?? 0,
    settled: result.store?.settled ?? 0,
  };
}

/**
 * The store's name as the report shows it: its own, else the seller a pasted listing names
 * (`resolved_from.seller_name`), else its handle, else what was checked.
 */
export function storeName(result: StoreLookup): string {
  return (
    result.store?.name ??
    result.resolved_from?.seller_name ??
    result.store?.current_handle ??
    result.display
  );
}

/**
 * Whether the reader follows the checked store, as her checks say (`GET /me/checks` `followed`:
 * the stores she follows, the same list that tags a recent check "Suivie"); `null` while unknown
 * (signed out, not loaded yet, or a store with nothing public).
 */
export function followsStore(
  checks: { followed: readonly { store: { profile_id?: string | null } }[] } | null,
  profileId: string | null | undefined,
): boolean | null {
  if (!checks || !profileId) return null;
  return checks.followed.some((c) => c.store.profile_id === profileId);
}

/**
 * "+ Suivre" or "Suivie" on the report: her own tap wins; else the report's own state
 * (`viewer.following`, sent to a signed-in reader); else what her checks say (a report read before
 * the session came back has no `viewer`); else not followed.
 */
export function followedOf(
  tapped: boolean | null,
  result: Pick<StoreLookup, "viewer">,
  fromChecks: boolean | null,
): boolean {
  return tapped ?? result.viewer?.following ?? fromChecks ?? false;
}

/**
 * The link the report is about: a pasted listing whose public page names its seller
 * (`resolved_from`) is the seller's own page, which is what is shared, rated and reported; else
 * what was checked.
 */
export function reportLink(result: Pick<StoreLookup, "resolved_from">, input: string): string {
  return result.resolved_from?.seller_url ?? input;
}

/** Why a listing or a share link was not matched to a store (`unresolved`), or null. */
export type UnresolvedWhy = NonNullable<StoreLookup["unresolved"]>;

/**
 * The unresolved panel's words (the website's LinkUnresolved): the title says whether it was a
 * listing; the text says why (`verify.unresolvedWhy.<reason>`, with its platform), or the short
 * links' sentence (`verify.unresolved`) for a short link or an older answer without a reason.
 */
export function unresolvedWords(why: UnresolvedWhy | null): {
  title: "unresolvedListingTitle" | "unresolvedTitle";
  text:
    | { key: "unresolved" }
    | { key: `unresolvedWhy.${Exclude<UnresolvedWhy["reason"], "short_link">}`; platform: string };
  reason: UnresolvedWhy["reason"];
} {
  const reason = why?.reason ?? "short_link";
  return {
    title: why?.listing ? "unresolvedListingTitle" : "unresolvedTitle",
    text:
      why && why.reason !== "short_link"
        ? { key: `unresolvedWhy.${why.reason}`, platform: why.platform }
        : { key: "unresolved" },
    reason,
  };
}

/** Two letters for the store's mark. */
export function initialsOf(name: string): string {
  return name.replace(/^@/, "").slice(0, 2).toUpperCase();
}

/**
 * The lines of "EN BREF", in order (the website's `brief`): each is a word of
 * `verify.report.brief.<key>` with its values. Facts only, never a label.
 */
export type BriefLine =
  | { key: "reports"; values: { n: number; under: number } }
  | { key: "none" }
  | { key: "owner"; since: string | null }
  | { key: "notOwner" }
  | { key: "answers"; values: { answered: number; n: number; settled: number } }
  | { key: "photos"; values: { n: number } }
  | { key: "orders"; values: { n: number } };

export function briefLines(result: StoreLookup): BriefLine[] {
  const { reviewed, under, answered, settled } = reportCounts(result);
  const store = result.store;
  const lines: BriefLine[] = [
    reviewed > 0 ? { key: "reports", values: { n: reviewed, under } } : { key: "none" },
    store?.owner_verified ? { key: "owner", since: store.verified_since } : { key: "notOwner" },
  ];
  if (reviewed > 0) lines.push({ key: "answers", values: { answered, n: reviewed, settled } });
  if (result.photos && result.photos.also_on_other_stores > 0)
    lines.push({ key: "photos", values: { n: result.photos.also_on_other_stores } });
  if (result.commerce && result.commerce.orders_delivered_confirmed > 0)
    lines.push({ key: "orders", values: { n: result.commerce.orders_delivered_confirmed } });
  return lines;
}

/**
 * The facts line of the share card (the website's `shareFacts`): what the report counts, never a
 * person. Each is a word of `verify.report.shareFacts.<key>`.
 */
export type ShareFact =
  | { key: "reviewed"; values: { n: number } }
  | { key: "answers"; values: { answered: number; n: number } }
  | { key: "photos"; values: { n: number } }
  | { key: "orders"; values: { n: number } };

export function shareFacts(result: StoreLookup): ShareFact[] {
  const { reviewed, answered } = reportCounts(result);
  const photos = result.photos?.also_on_other_stores ?? 0;
  const orders = result.commerce?.orders_delivered_confirmed ?? 0;
  const facts: ShareFact[] = [{ key: "reviewed", values: { n: reviewed } }];
  if (reviewed > 0) facts.push({ key: "answers", values: { answered, n: reviewed } });
  if (photos > 0) facts.push({ key: "photos", values: { n: photos } });
  if (orders > 0) facts.push({ key: "orders", values: { n: orders } });
  return facts;
}

/** A count map's non-zero entries, the biggest first (the website's `countsOf`). */
export function countsOf(map: Record<string, number> | null | undefined): [string, number][] {
  return Object.entries(map ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
}

/**
 * One "{n} × {label}" chip of the reports: by type, then by status, then by outcome. A code found in
 * both the statuses and the outcomes is the same fact told twice (a claim left without an answer is
 * `unanswered` in both): it is shown once, with the statuses.
 */
export type CountChip = {
  key: string;
  group: "type" | "status" | "outcome";
  code: string;
  n: number;
};

export function countChips(
  side: Pick<SideFacts, "by_type" | "by_status" | "by_outcome">,
): CountChip[] {
  const of = (group: CountChip["group"], map: Record<string, number> | null | undefined) =>
    countsOf(map).map(([code, n]) => ({ key: `${group}-${code}`, group, code, n }));
  const statuses = of("status", side.by_status);
  const told = new Set(statuses.map((c) => c.code));
  return [
    ...of("type", side.by_type),
    ...statuses,
    ...of("outcome", side.by_outcome).filter((c) => !told.has(c.code)),
  ];
}

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** A claim status the website words (`verify.statuses.<code>`); any other code is humanized. */
export function isClaimStatus(code: string): code is ClaimStatus {
  return (CLAIM_STATUSES as readonly string[]).includes(code);
}

/** `closed_by_moderation` -> `closed by moderation` (a code the words do not know yet). */
export function humanize(code: string): string {
  return code.replace(/_/g, " ");
}

/** A report row opens its public dispute only once published with a case number. */
export function rowOpens(row: StoreLookup["reports"][number]): boolean {
  return row.state !== "under_review" && !!row.case_number;
}

/** The middle of the incident's month (`YYYY-MM`), so a time zone never moves it a month. */
export function monthDate(month: string): Date {
  return new Date(`${month}-15T12:00:00Z`);
}

/** A bar's share, 0 to 1 (a count of nothing is an empty bar, never a division by zero). */
export function ratio(part: number, whole: number): number {
  if (!(whole > 0)) return 0;
  return Math.min(1, Math.max(0, part / whole));
}

/**
 * The photos block's summary (drawing: "4 photos sur 12 vues sur d'autres boutiques"): which line
 * (`verify.report.photos.line.<line>`), its sub-line (`sub.<sub>`) and the note on the right
 * (`note.<note>`).
 */
export function photoSummary(photos: NonNullable<StoreLookup["photos"]>): {
  line: "elsewhere" | "originals" | "indexed" | "none";
  sub: "elsewhere" | "originals" | "indexed";
  note: "originals" | "index";
  values: { n: number; of: number; originals: number };
} {
  const indexed = photos.photos_indexed;
  const elsewhere = photos.also_on_other_stores;
  const originals = photos.originals_registered;
  const values = {
    n: elsewhere > 0 ? elsewhere : indexed,
    of: indexed,
    originals,
  };
  const note = originals > 0 ? "originals" : "index";
  if (elsewhere > 0) return { line: "elsewhere", sub: "elsewhere", note, values };
  if (originals > 0) return { line: "originals", sub: "originals", note, values };
  if (indexed > 0) return { line: "indexed", sub: "indexed", note, values };
  return { line: "none", sub: "indexed", note, values };
}

/** The criteria the ratings have an average for, in the window's order. */
export function ratedCriteria(
  averages: Record<string, number> | null | undefined,
): { code: ReceiptCriterion; value: number }[] {
  if (!averages) return [];
  return RECEIPT_CRITERIA.filter((c) => typeof averages[c] === "number").map((c) => ({
    code: c,
    value: averages[c],
  }));
}

/**
 * The link a shared report carries: the short code's address from `POST /lookup/store/share`,
 * else the website's report page for the store link (store links are public; a number never
 * travels, so this is only ever called for a store).
 */
export function shareLinkOf(
  shareUrl: string | null | undefined,
  input: string,
  web: string,
): string {
  return shareUrl || `${web}${scanReportHref(input)}`;
}

/** The share card's link line without its scheme ("t.tn/check/s/AB12 · faits seulement"). */
export function linkMeta(link: string | null | undefined): string {
  return (link ?? "").replace(/^https?:\/\//, "");
}

/** `https://wa.me/?text=…`: WhatsApp opens with the text ready to send to a contact the reader picks. */
export function whatsappShareHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** A photo served by the API: relative paths are prefixed with the API's origin. */
export function absoluteUrl(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  return url.startsWith("/") ? `${origin}${url}` : url;
}

/* ---------------------------------------------------------------- a number's report */

/** One reviewed claim of a private report (`BuyerReportItemOut` / `AgentReportItemOut`). */
export interface PrivateItem {
  month: string;
  type: string;
  status: string;
  outcome: string | null;
  replied: boolean;
}

export function buyerItems(report: NonNullable<PhoneLookup["buyer_report"]>): PrivateItem[] {
  return report.items.map((i) => ({ ...i, replied: i.buyer_replied }));
}

export function agentItems(
  report: NonNullable<PhoneLookup["delivery_agent_report"]>,
): PrivateItem[] {
  return report.items.map((i) => ({ ...i, replied: i.agent_replied }));
}

/** The rows a private report shows: six, then all of them after "Tout afficher (n)". */
export function shownRows<T>(items: readonly T[], all: boolean): readonly T[] {
  return all ? items : items.slice(0, PRIVATE_ROWS);
}

/** The watermark of a private report: the lookup's code and the reader's @nickname. */
export function watermarkText(code: string, nickname: string | null | undefined): string {
  return nickname ? `${code} · @${nickname.replace(/^@/, "")}` : code;
}

/** The watermark of a number's report: the buyer report's, else the agent report's, else none. */
export function watermarkOf(result: PhoneLookup): string | null {
  return result.buyer_report?.watermark ?? result.delivery_agent_report?.watermark ?? null;
}

/**
 * The action under a number's report (the website's sticky bar): none on one's own number; a
 * verified store reports the buyer (`?about=buyer`), anyone else files about the number. Words:
 * `verify.phone.actions.<line>` / `.<label>`.
 */
export function phoneAction(
  result: Pick<PhoneLookup, "is_self" | "buyer_report">,
  verifiedStore: boolean,
): { about: "buyer" | "number"; line: "lineStore" | "line"; label: "reportBuyer" | "file" } | null {
  if (result.is_self) return null;
  const asStore = result.buyer_report !== null || verifiedStore;
  return asStore
    ? { about: "buyer", line: "lineStore", label: "reportBuyer" }
    : { about: "number", line: "line", label: "file" };
}

/** One's own number (`is_self`): what is on file on every side the API gives. */
export function ownSides(
  result: PhoneLookup,
): { key: "asSeller" | "asBuyer" | "asDelivery"; side: SideFacts }[] {
  const sides = [
    { key: "asSeller" as const, side: result.claims_by_buyers },
    { key: "asBuyer" as const, side: result.claims_by_sellers },
    { key: "asDelivery" as const, side: result.claims_as_delivery },
  ];
  return sides.filter((s): s is { key: typeof s.key; side: SideFacts } => s.side !== null);
}

/* ---------------------------------------------------------------- "Ajouter une preuve d'achat" */

/** The kinds a proof of purchase may be: the reference's list (the backend's setting), active ones only. */
export function receiptKinds(
  reference: { rating_proof_kinds?: string[]; evidence_kinds: { code: string }[] } | null,
): string[] {
  if (!reference) return [...RECEIPT_KINDS_FALLBACK];
  const active = new Set(reference.evidence_kinds.map((k) => k.code));
  const listed = reference.rating_proof_kinds ?? [...RECEIPT_KINDS_FALLBACK];
  return listed.filter((code) => active.has(code));
}

export type ReceiptMarks = Record<ReceiptCriterion, number | null>;

export const NO_MARKS: ReceiptMarks = {
  matches_photos: null,
  delivery_time: null,
  communication: null,
  packaging: null,
};

/** The proof can be sent: a file, a kind, and the four marks. */
export function receiptReady(d: {
  hasFile: boolean;
  kind: string | null;
  marks: ReceiptMarks;
}): boolean {
  return d.hasFile && !!d.kind && RECEIPT_CRITERIA.every((c) => d.marks[c] !== null);
}

/** The kind the window shows as chosen: the reader's, while still offered, else the first one. */
export function chosenKind(kind: string | null, kinds: readonly string[]): string | null {
  return kind && kinds.includes(kind) ? kind : (kinds[0] ?? null);
}

export type ReceiptError = (typeof RECEIPT_ERRORS)[number];

/**
 * Where the words of an error of `POST /ratings` come from: the window's own
 * (`verify.receipt.errors.<code>`), the shared `errors.codes`, else the generic line.
 */
export function receiptErrorWord(
  code: string,
  sharedHas: (code: string) => boolean,
): { from: "receipt"; code: ReceiptError } | { from: "codes"; code: string } | { from: "generic" } {
  if ((RECEIPT_ERRORS as readonly string[]).includes(code))
    return { from: "receipt", code: code as ReceiptError };
  if (sharedHas(code)) return { from: "codes", code };
  return { from: "generic" };
}

/** After these errors the uploaded file can't back a rating again: a retry uploads afresh. */
export function dropsUpload(code: string): boolean {
  return code === "receipt_reused" || code === "already_rated";
}

/* ---------------------------------------------------------------- "Signaler une erreur" */

/** The ticket subject of "Signaler une erreur dans ce rapport" (the website's preset). */
export const ERROR_TICKET_SUBJECT = "idea";
/** The shortest text a ticket accepts (frontend/src/features/shell/tickets/data.ts `MIN_TEXT`). */
export const TICKET_MIN_TEXT = 20;

/** The proof buttons of a ticket and the evidence kind each file is filed under (the website's `PROOFS`). */
export const TICKET_PROOFS: readonly {
  key: "shot" | "photo" | "file";
  icon: "image" | "picture" | "clipboard";
  kind: string;
  camera: boolean;
}[] = [
  { key: "shot", icon: "image", kind: "chat_screenshot", camera: false },
  { key: "photo", icon: "picture", kind: "item_photo", camera: true },
  { key: "file", icon: "clipboard", kind: "other", camera: false },
];

/** Whether the details of a ticket can be sent (the website's `answered()` for question 4). */
export function ticketReady(d: {
  reason: string | null;
  text: string;
  textBad: boolean;
  proofRequired: boolean;
  proofs: number;
}): boolean {
  return (
    !!d.reason &&
    d.text.trim().length >= TICKET_MIN_TEXT &&
    !d.textBad &&
    (!d.proofRequired || d.proofs > 0)
  );
}

/** A link worth sending as "which one" (the website's `linkOf`: more than 8 characters). */
export function ticketLink(text: string): string | null {
  const t = text.trim();
  return t.length > 8 ? t : null;
}
