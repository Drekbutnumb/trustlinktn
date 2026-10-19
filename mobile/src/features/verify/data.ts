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

export const SCAN_STEP_MS = 220;
export const MIN_SCAN_MS = 900;
export const SUGGEST_CLOSE_MS = 180;
export const COPIED_MS = 1600;

export type SummaryCode = (typeof SUMMARY_CODES)[number];

export function isSummaryCode(code: string): code is SummaryCode {
  return (SUMMARY_CODES as readonly string[]).includes(code);
}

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

export type Target = { kind: "store" | "phone"; value: string };

export function targetOf(raw: string): Target | "words" | null {
  if (!raw.trim()) return null;
  const found = detect(raw, "buyer");
  if (!found || found.kind === "unknown") return "words";
  return { kind: found.kind === "phone" ? "phone" : "store", value: found.value };
}

export function pastedText(raw: string): string {
  const text = raw.trim();
  return parseTunisianPhone(text)?.display ?? text;
}

export function detectedPlatform(raw: string): DetectedPlatform | null {
  const found = detect(raw, "buyer");
  return found && found.kind !== "unknown" ? found.platform : null;
}

export type StripStep =
  | { step: "idle" | "words" | "signIn" | "error" }
  | { step: "scanning"; kind: "store" | "phone"; target: string }
  | { step: "store" | "unresolved"; input: string }
  | { step: "phone"; display: string };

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

export function searchFolded(step: StripStep["step"]): boolean {
  return (
    step === "scanning" ||
    step === "store" ||
    step === "phone" ||
    step === "signIn" ||
    step === "unresolved"
  );
}

export const BAR_MAX = 22;
export const MONO_ADVANCE = 0.6;

export function monoFit(width: number, size: number): number {
  if (!(width > 0) || !(size > 0)) return BAR_MAX;
  return Math.max(8, Math.floor(width / (size * MONO_ADVANCE)));
}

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

export function barIcon(platform: DetectedPlatform | null): "phone" | "storefront" | "link" {
  if (platform === "phone") return "phone";
  if (!platform || platform === "link") return "link";
  return "storefront";
}

export function reportCounts(result: StoreLookup) {
  const side = result.claims_by_buyers;
  return {
    reviewed: side.reviewed_total,
    under: side.under_review + side.under_final_review,
    answered: result.store?.answered ?? 0,
    settled: result.store?.settled ?? 0,
  };
}

export function storeName(result: StoreLookup): string {
  return (
    result.store?.name ??
    result.resolved_from?.seller_name ??
    result.store?.current_handle ??
    result.display
  );
}

export function followsStore(
  checks: { followed: readonly { store: { profile_id?: string | null } }[] } | null,
  profileId: string | null | undefined,
): boolean | null {
  if (!checks || !profileId) return null;
  return checks.followed.some((c) => c.store.profile_id === profileId);
}

export function followedOf(
  tapped: boolean | null,
  result: Pick<StoreLookup, "viewer">,
  fromChecks: boolean | null,
): boolean {
  return tapped ?? result.viewer?.following ?? fromChecks ?? false;
}

export function reportLink(result: Pick<StoreLookup, "resolved_from">, input: string): string {
  return result.resolved_from?.seller_url ?? input;
}

export type UnresolvedWhy = NonNullable<StoreLookup["unresolved"]>;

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

export function initialsOf(name: string): string {
  return name.replace(/^@/, "").slice(0, 2).toUpperCase();
}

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

export function countsOf(map: Record<string, number> | null | undefined): [string, number][] {
  return Object.entries(map ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
}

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

export function isClaimStatus(code: string): code is ClaimStatus {
  return (CLAIM_STATUSES as readonly string[]).includes(code);
}

export function humanize(code: string): string {
  return code.replace(/_/g, " ");
}

export function rowOpens(row: StoreLookup["reports"][number]): boolean {
  return row.state !== "under_review" && !!row.case_number;
}

export function monthDate(month: string): Date {
  return new Date(`${month}-15T12:00:00Z`);
}

export function ratio(part: number, whole: number): number {
  if (!(whole > 0)) return 0;
  return Math.min(1, Math.max(0, part / whole));
}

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

export function ratedCriteria(
  averages: Record<string, number> | null | undefined,
): { code: ReceiptCriterion; value: number }[] {
  if (!averages) return [];
  return RECEIPT_CRITERIA.filter((c) => typeof averages[c] === "number").map((c) => ({
    code: c,
    value: averages[c],
  }));
}

export function shareLinkOf(
  shareUrl: string | null | undefined,
  input: string,
  web: string,
): string {
  return shareUrl || `${web}${scanReportHref(input)}`;
}

export function linkMeta(link: string | null | undefined): string {
  return (link ?? "").replace(/^https?:\/\//, "");
}

export function whatsappShareHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function absoluteUrl(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  return url.startsWith("/") ? `${origin}${url}` : url;
}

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

export function shownRows<T>(items: readonly T[], all: boolean): readonly T[] {
  return all ? items : items.slice(0, PRIVATE_ROWS);
}

export function watermarkText(code: string, nickname: string | null | undefined): string {
  return nickname ? `${code} · @${nickname.replace(/^@/, "")}` : code;
}

export function watermarkOf(result: PhoneLookup): string | null {
  return result.buyer_report?.watermark ?? result.delivery_agent_report?.watermark ?? null;
}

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

export function receiptReady(d: {
  hasFile: boolean;
  kind: string | null;
  marks: ReceiptMarks;
}): boolean {
  return d.hasFile && !!d.kind && RECEIPT_CRITERIA.every((c) => d.marks[c] !== null);
}

export function chosenKind(kind: string | null, kinds: readonly string[]): string | null {
  return kind && kinds.includes(kind) ? kind : (kinds[0] ?? null);
}

export type ReceiptError = (typeof RECEIPT_ERRORS)[number];

export function receiptErrorWord(
  code: string,
  sharedHas: (code: string) => boolean,
): { from: "receipt"; code: ReceiptError } | { from: "codes"; code: string } | { from: "generic" } {
  if ((RECEIPT_ERRORS as readonly string[]).includes(code))
    return { from: "receipt", code: code as ReceiptError };
  if (sharedHas(code)) return { from: "codes", code };
  return { from: "generic" };
}

export function dropsUpload(code: string): boolean {
  return code === "receipt_reused" || code === "already_rated";
}

export const ERROR_TICKET_SUBJECT = "idea";
export const TICKET_MIN_TEXT = 20;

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

export function ticketLink(text: string): string | null {
  const t = text.trim();
  return t.length > 8 ? t : null;
}
