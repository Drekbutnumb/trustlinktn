/**
 * "Vérifier" on the phone (website: frontend/src/features/verify, drawing verify-desktop): its lists
 * as data (a sample, a step or a section is one more item) and the pure rules of the screen.
 * Words live in the website's `verify` namespace; here only codes, icons and values.
 *
 * The website's data.ts reads `@/lib/demo` and `@/lib/scan`, which the app does not sync yet: the
 * demo inputs are spelled here (the same values as frontend/src/lib/demo.ts) and the classifier is
 * the copy in `./detect`.
 */
import type { IconName } from "@/components/ui";
import type { StoreLookup } from "@/lib/api";
import { scanReportHref } from "@/lib/routes";

import { detect, parseTunisianPhone, type DetectedPlatform } from "./detect";

/** The demo seed's inputs (frontend/src/lib/demo.ts `DEMO_STORES` / `DEMO_NUMBERS`). */
export const DEMO_STORES = {
  corroborated: "tiktok.com/@bestdeals.tn.demo",
  resolved: "instagram.com/chic.store.demo",
} as const;
export const DEMO_NUMBERS = { anyTunisian: "+216 22 123 456" } as const;

/** "Essayer :" (store links are public, the number is any number nobody reported). */
export const SAMPLES: readonly { key: "store" | "number" | "verified"; value: string }[] = [
  { key: "store", value: DEMO_STORES.corroborated },
  { key: "number", value: DEMO_NUMBERS.anyTunisian },
  { key: "verified", value: DEMO_STORES.resolved },
];

/** How it works (drawing: 01 COLLER, 02 RASSEMBLER, 03 DÉCIDER). */
export const HOW: readonly { key: "paste" | "gather" | "decide"; icon: IconName }[] = [
  { key: "paste", icon: "search" },
  { key: "gather", icon: "sparkles" },
  { key: "decide", icon: "verify" },
];

/** What the scan gathers, in order (the steps light up one after the other). */
export const SCAN_STEPS = {
  store: ["identity", "reports", "answers", "photos", "orders"],
  phone: ["identity", "reports", "private"],
} as const;

/** One step of the scan lights up every this many ms (the website's interval). */
export const SCAN_STEP_MS = 220;
/** The scan shows its steps at least this long, so the reader sees what is gathered. */
export const MIN_SCAN_MS = 900;

/** The facts a check summarises (`GET /me/checks` `summary` codes), each with its own words. */
export const SUMMARY_CODES = [
  "reviewed_claims",
  "under_review",
  "public_disputes",
  "answered",
  "settled",
  "confirmed_orders",
  "photos_elsewhere",
] as const;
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

/** The store's name as the report shows it: its own, else its handle, else what was checked. */
export function storeName(result: StoreLookup): string {
  return result.store?.name ?? result.store?.current_handle ?? result.display;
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

/** A report row opens its public dispute only once published with a case number. */
export function rowOpens(row: StoreLookup["reports"][number]): boolean {
  return row.state !== "under_review" && !!row.case_number;
}

/** The middle of the incident's month (`YYYY-MM`), so a time zone never moves it a month. */
export function monthDate(month: string): Date {
  return new Date(`${month}-15T12:00:00Z`);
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

/** A photo served by the API: relative paths are prefixed with the API's origin. */
export function absoluteUrl(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  return url.startsWith("/") ? `${origin}${url}` : url;
}

/* ---------------------------------------------------------------- "Signaler une erreur" */

/** The ticket subject of "Signaler une erreur dans ce rapport" (the website's preset). */
export const ERROR_TICKET_SUBJECT = "idea";
/** The shortest text a ticket accepts (frontend/src/features/shell/tickets/data.ts `MIN_TEXT`). */
export const TICKET_MIN_TEXT = 20;

/** The proof buttons of a ticket and the evidence kind each file is filed under (the website's `PROOFS`). */
export const TICKET_PROOFS: readonly {
  key: "shot" | "photo" | "file";
  icon: IconName;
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
