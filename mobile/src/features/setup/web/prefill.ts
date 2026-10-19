import type { StorePrefill, StoreReference } from "./api";
import { normaliseHashtag } from "./components/steps/rules";
import type { UseStoreSetup } from "./hooks/useStoreSetup";
import type { DetailsDraft, PrefillProps } from "./types";

export const PREFILL_FIELDS = ["tagline", "categories", "hashtags", "logo"] as const;
export type PrefillField = (typeof PREFILL_FIELDS)[number];

export const PAGE_PICTURE_ID = "page-picture";

export const PREFILL_REMOVED = [
  "page_text",
  "link",
  "email",
  "verification_code",
  "mention",
  "hashtag",
  "phone_number",
  "label_word",
] as const;
export type PrefillRemoved = (typeof PREFILL_REMOVED)[number];

export const PREFILL_UNREAD = ["blocked", "not_found", "other_account", "error"] as const;
export type PrefillUnread = (typeof PREFILL_UNREAD)[number];

export const PREFILL_POLL_MS = 5000;
export const PREFILL_POLL_MAX = 12;

export type PrefillState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "reading" }
  | { status: "unavailable"; lastResult: string | null }
  | { status: "empty"; proposal: StorePrefill }
  | { status: "error"; code: string }
  | { status: "proposed"; proposal: StorePrefill; fields: PrefillField[]; keeping: boolean }
  | { status: "kept"; proposal: StorePrefill; fields: PrefillField[] };

export type PrefillPatch = Partial<Pick<DetailsDraft, PrefillField>>;

export interface PrefillPlan {
  patch: PrefillPatch;
  fields: PrefillField[];
}

function topCategories(reference: StoreReference): Set<string> {
  return new Set(reference.categories.filter((c) => c.parent === null).map((c) => c.code));
}

export function prefillPlan(
  proposal: StorePrefill,
  details: DetailsDraft,
  reference: StoreReference,
  hashtagsMax: number,
): PrefillPlan {
  const patch: PrefillPatch = {};

  const line = proposal.tagline?.value.trim() ?? "";
  if (line && line !== details.tagline.trim()) patch.tagline = line;

  const known = topCategories(reference);
  const categories = (proposal.categories?.value ?? []).filter(
    (code, index, all) =>
      known.has(code) && !details.categories.includes(code) && all.indexOf(code) === index,
  );
  if (categories.length > 0) patch.categories = [...details.categories, ...categories];

  const room = Math.max(0, hashtagsMax - details.hashtags.length);
  const tags: string[] = [];
  for (const raw of proposal.hashtags?.value ?? []) {
    const tag = normaliseHashtag(raw);
    if (tags.length >= room) break;
    if (tag && !details.hashtags.includes(tag) && !tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > 0) patch.hashtags = [...details.hashtags, ...tags];

  if (proposal.logo && details.logo === null) {
    patch.logo = { id: PAGE_PICTURE_ID, url: proposal.logo.url };
  }

  return { patch, fields: PREFILL_FIELDS.filter((field) => field in patch) };
}

export function removedOf(proposal: StorePrefill): PrefillRemoved[] {
  const removed = new Set(proposal.tagline?.removed ?? []);
  return PREFILL_REMOVED.filter((code) => removed.has(code));
}

export function unreadReason(lastResult: string | null): PrefillUnread | null {
  return (PREFILL_UNREAD as readonly string[]).includes(lastResult ?? "")
    ? (lastResult as PrefillUnread)
    : null;
}

export function prefillOf(
  setup: Pick<UseStoreSetup, "prefill" | "fillFromPage" | "keepPrefill" | "undoPrefill">,
): PrefillProps {
  return {
    state: setup.prefill,
    onFill: () => void setup.fillFromPage(),
    onKeep: () => void setup.keepPrefill(),
    onUndo: setup.undoPrefill,
  };
}

export function splitPatch(
  patch: Partial<DetailsDraft>,
  held: PrefillPatch,
): { held: PrefillPatch; rest: Partial<DetailsDraft> } {
  const mine: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key in held) mine[key] = value;
    else rest[key] = value;
  }
  return { held: mine as PrefillPatch, rest: rest as Partial<DetailsDraft> };
}
