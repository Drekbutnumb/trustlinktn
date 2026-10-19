import type { BracketState } from "@/components/brand";
import { asTier, type Reference, type StoreLookup } from "@/lib/api";

import { SCAN_STEPS, STEP_COUNT, tierDef } from "./data";
import type { CodeCount, LinkedIdentifier, ReportView, ScanState, ScanStepId } from "./types";

function codeCounts(map: Record<string, number> | null | undefined): CodeCount[] {
  if (!map) return [];
  return Object.entries(map)
    .filter(([, count]) => typeof count === "number" && count > 0)
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

function sumCounts(
  ...maps: Array<Record<string, number> | null | undefined>
): Record<string, number> {
  const merged: Record<string, number> = {};
  for (const map of maps) {
    if (!map) continue;
    for (const [code, count] of Object.entries(map)) {
      if (typeof count !== "number") continue;
      merged[code] = (merged[code] ?? 0) + count;
    }
  }
  return merged;
}

export function handleFromDisplay(display: string): string {
  const trimmed = display.trim();
  const at = trimmed.lastIndexOf("@");
  if (at !== -1) {
    const handle = trimmed
      .slice(at + 1)
      .trim()
      .replace(/\/+$/, "");
    if (handle) return handle;
  }
  const colon = trimmed.indexOf(": ");
  const rest = colon === -1 ? trimmed : trimmed.slice(colon + 2).trim();
  const withoutProtocol = rest.replace(/\/+$/, "").replace(/^[a-z]+:\/\//i, "");
  const slash = withoutProtocol.indexOf("/");
  if (slash === -1) return withoutProtocol || trimmed;
  const path = withoutProtocol.slice(slash + 1);
  return path || withoutProtocol;
}

export function initialOf(handle: string): string {
  const match = handle.match(/[\p{L}\p{N}]/u);
  return match ? match[0].toUpperCase() : "?";
}

function endsWithHandle(display: string, handle: string): boolean {
  if (!handle) return false;
  const lower = display.toLowerCase();
  const h = handle.toLowerCase();
  if (!lower.endsWith(h)) return false;
  const before = lower[lower.length - h.length - 1];
  return before === undefined || /[^\p{L}\p{N}_.-]/u.test(before);
}

export function resolveHeadline(
  display: string,
  handle: string,
  previousHandles: readonly string[],
): { headline: string; typedFormerHandle: string | null } {
  const shown = display.trim().replace(/\/+$/, "");
  if (endsWithHandle(shown, handle)) return { headline: display, typedFormerHandle: null };
  const former = previousHandles.find((h) => endsWithHandle(shown, h));
  if (!former) return { headline: display, typedFormerHandle: null };
  return {
    headline: shown.slice(0, shown.length - former.length) + handle,
    typedFormerHandle: former,
  };
}

export function isEmptyResult(result: StoreLookup): boolean {
  const side = result.claims_by_buyers;
  const store = result.store;
  const photos = result.photos;
  const commerce = result.commerce;
  return (
    asTier(side.tier) === "no_reports" &&
    side.reviewed_total === 0 &&
    side.under_review === 0 &&
    side.under_final_review === 0 &&
    !(store?.owner_verified ?? false) &&
    !store?.first_seen &&
    (store?.previous_handles.length ?? 0) === 0 &&
    (photos?.photos_indexed ?? 0) === 0 &&
    (commerce?.orders_delivered_confirmed ?? 0) === 0
  );
}

export function mapLookup(result: StoreLookup): ReportView {
  const side = result.claims_by_buyers;
  const store = result.store;
  const photos = result.photos;
  const commerce = result.commerce;
  const tier = asTier(side.tier);
  const handle = store?.current_handle?.trim() || handleFromDisplay(result.display);
  const previousHandles = (store?.previous_handles ?? []).filter((h) => h && h !== handle);
  const linked: LinkedIdentifier[] = previousHandles.map((display) => ({
    display,
    role: "former_name",
  }));
  const { headline, typedFormerHandle } = resolveHeadline(result.display, handle, previousHandles);
  const def = tierDef(tier);
  const counts = {
    reviewed: side.reviewed_total,
    underReview: side.under_review,
    underFinalReview: side.under_final_review,
  };

  return {
    kind: isEmptyResult(result) ? "empty" : "report",
    display: result.display,
    handle,
    headline,
    typedFormerHandle,
    initial: initialOf(handle),
    tier,
    tierCount: counts[def.countOf],
    reviewed: side.reviewed_total,
    underReview: side.under_review,
    underFinalReview: side.under_final_review,
    answered: store?.answered ?? 0,
    settled: store?.settled ?? 0,
    byType: codeCounts(side.by_type),
    pendingByType: codeCounts(
      sumCounts(side.under_review_by_type, side.under_final_review_by_type),
    ),
    byStatus: codeCounts(side.by_status),
    byOutcome: codeCounts(side.by_outcome),
    ownerVerified: store?.owner_verified ?? false,
    verifiedSince: store?.verified_since ?? null,
    firstSeen: store?.first_seen ?? null,
    previousHandles,
    nameChanges: store?.name_changes ?? previousHandles.length,
    photosIndexed: photos?.photos_indexed ?? 0,
    photosAlsoOnOtherStores: photos?.also_on_other_stores ?? 0,
    originalsRegistered: photos?.originals_registered ?? 0,
    ordersConfirmed: commerce?.orders_delivered_confirmed ?? 0,
    distinctBuyers: commerce?.distinct_buyers ?? 0,
    ratingsCount: commerce?.ratings?.count ?? 0,
    linked,
    linkUnresolved: result.link_unresolved,
  };
}

export function lateReplyCount(view: ReportView): number {
  return view.byStatus.find((entry) => entry.code === "unanswered")?.count ?? 0;
}

export interface ResponseWindow {
  min: number;
  max: number;
}

export function responseWindow(
  view: ReportView,
  reference: Reference | null,
): ResponseWindow | null {
  if (!reference || view.byType.length === 0) return null;
  const fallback = reference.limits?.default_response_window_days;
  const days: number[] = [];
  for (const entry of view.byType) {
    const own = reference.claim_types.find((type) => type.code === entry.code);
    const value = own?.response_window_days ?? fallback;
    if (typeof value !== "number") return null;
    days.push(value);
  }
  return { min: Math.min(...days), max: Math.max(...days) };
}

export type HistoryRowKind = "firstSeen" | "verified" | "renamed" | "reviewed" | "underReview";

export interface HistoryRow {
  kind: HistoryRowKind;
  date: string | null;
  values?: Record<string, string | number>;
}

export function historyRows(view: ReportView): HistoryRow[] {
  const rows: HistoryRow[] = [];
  if (view.firstSeen) rows.push({ kind: "firstSeen", date: view.firstSeen });
  if (view.ownerVerified && view.verifiedSince) {
    rows.push({ kind: "verified", date: view.verifiedSince });
  }
  const handles = [...view.previousHandles, view.handle];
  for (let i = 0; i < handles.length - 1; i++) {
    rows.push({ kind: "renamed", date: null, values: { from: handles[i], to: handles[i + 1] } });
  }
  if (view.reviewed > 0)
    rows.push({ kind: "reviewed", date: null, values: { count: view.reviewed } });
  const pending = view.underReview + view.underFinalReview;
  if (pending > 0) rows.push({ kind: "underReview", date: null, values: { count: pending } });
  return rows.sort((a, b) => {
    if (a.date && b.date) return a.date.localeCompare(b.date);
    if (a.date) return -1;
    if (b.date) return 1;
    return 0;
  });
}

export interface ConsoleChrome {
  brackets: BracketState;
  led2: boolean;
  led3: boolean;
  segmentsActive: number;
  segmentsComplete: boolean;
  glow: string;
  scanning: boolean;
  done: boolean;
}

export function consoleChrome(state: ScanState): ConsoleChrome {
  const scanning = state.phase === "scanning";
  const settled = state.phase === "report" || state.phase === "empty";
  const done = state.phase !== "idle" && !scanning;
  const locked =
    state.phase === "phone-gate" ||
    state.phase === "store-gate" ||
    state.phase === "unknown" ||
    state.phase === "error";
  let brackets: BracketState = "idle";
  if (scanning) brackets = "scanning";
  else if (settled) brackets = "done";
  else if (locked) brackets = "locked";

  let glow = 0;
  if (scanning) glow = 0.15 + state.step * 0.1;
  else if (settled) glow = 0.45;

  return {
    brackets,
    led2: scanning || done,
    led3: done,
    segmentsActive: scanning
      ? Math.min(state.step, STEP_COUNT - 1)
      : state.step > 0
        ? state.step
        : -1,
    segmentsComplete: done,
    glow: `${Math.round(glow * 100)}%`,
    scanning,
    done,
  };
}

export function announcedStep(step: number): ScanStepId | null {
  if (step < 1) return null;
  return SCAN_STEPS[Math.min(step, STEP_COUNT - 2)] ?? null;
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, ms);
  const minutes = Math.floor(total / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  const tenths = Math.floor((total % 1000) / 100);
  const z = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${z(minutes)}:${z(seconds)}.${tenths}`;
}

export function formatClock(date: Date): string {
  const z = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${z(date.getHours())}:${z(date.getMinutes())}:${z(date.getSeconds())}`;
}

export function newScanId(random: () => number = Math.random): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  let id = "";
  for (let i = 0; i < 5; i++) id += alphabet[Math.floor(random() * alphabet.length)];
  return id;
}

export function buildPermalink(input: string, origin: string, pathname: string): string {
  const base = `${origin.replace(/\/+$/, "")}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
  return `${base}?q=${encodeURIComponent(input)}`;
}

export function displayPermalink(permalink: string): string {
  const shown = permalink.replace(/^[a-z]+:\/\//i, "").replace(/\/\?/, "?");
  try {
    return decodeURIComponent(shown);
  } catch {
    return shown;
  }
}

export function capitalizeFirst(text: string, locale?: string): string {
  const [first = ""] = Array.from(text);
  return first.toLocaleUpperCase(locale) + text.slice(first.length);
}

export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
