// SYNCED FROM frontend/src/features/dashboard-b/../setup/prefill.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * "Remplir depuis ma page" (build map STO-8, drawing start-desktop `fillFromPage`): what the
 * page's proposal (`GET /me/store/prefill`) changes in the form, pure (tested in
 * `__tests__/prefill.test.ts`). The drawing's rules: the line is replaced, the page's categories
 * join the ones picked, its hashtags join the store's own up to the limit; the logo only while
 * there is none. A code the store lists do not have is left out (unknown -> left empty).
 * Nothing here saves: the page keeps the proposal apart until the store saves it.
 */
import type { StorePrefill, StoreReference } from "./api";
import { normaliseHashtag } from "./components/steps/rules";
import type { UseStoreSetup } from "./hooks/useStoreSetup";
import type { DetailsDraft, PrefillProps } from "./types";

/** The fields the button may fill, in the form's order. */
export const PREFILL_FIELDS = ["tagline", "categories", "hashtags", "logo"] as const;
export type PrefillField = (typeof PREFILL_FIELDS)[number];

/** The logo shown while the page's picture is only proposed (not a picture of the store yet). */
export const PAGE_PICTURE_ID = "page-picture";

/**
 * What the server took out of the page's line (`tagline.removed`), in the order the note lists
 * them; words under `setup.steps.prefill.removed.<code>`.
 */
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

/** Why the page could not be read (`last_result`); words under `setup.steps.prefill.why.<code>`. */
export const PREFILL_UNREAD = ["blocked", "not_found", "other_account", "error"] as const;
export type PrefillUnread = (typeof PREFILL_UNREAD)[number];

/** While the page is being read: ask again every few seconds, for about a minute. */
export const PREFILL_POLL_MS = 5000;
export const PREFILL_POLL_MAX = 12;

/** Where the button stands (the page's hook keeps it). */
export type PrefillState =
  | { status: "idle" }
  | { status: "loading" }
  /** no reading of the page yet, one is on its way */
  | { status: "reading" }
  /** the page could not be read lately */
  | { status: "unavailable"; lastResult: string | null }
  /** read, but nothing to fill (or everything is already there) */
  | { status: "empty"; proposal: StorePrefill }
  | { status: "error"; code: string }
  /** filled, not saved: "vérifiez et corrigez" */
  | { status: "proposed"; proposal: StorePrefill; fields: PrefillField[]; keeping: boolean }
  /** the store saved what was filled */
  | { status: "kept"; proposal: StorePrefill; fields: PrefillField[] };

export type PrefillPatch = Partial<Pick<DetailsDraft, PrefillField>>;

export interface PrefillPlan {
  patch: PrefillPatch;
  /** The fields the proposal changes, in the form's order. */
  fields: PrefillField[];
}

/** The top-level categories of the store lists (the identity step offers only those). */
function topCategories(reference: StoreReference): Set<string> {
  return new Set(reference.categories.filter((c) => c.parent === null).map((c) => c.code));
}

/** What the proposal changes in `details`: nothing that is already there, nothing unknown. */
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

/** The removal codes of the line in the note's order (an unknown code is left out). */
export function removedOf(proposal: StorePrefill): PrefillRemoved[] {
  const removed = new Set(proposal.tagline?.removed ?? []);
  return PREFILL_REMOVED.filter((code) => removed.has(code));
}

/** Why the page was not read, as a code the page words (`null` = no reason given). */
export function unreadReason(lastResult: string | null): PrefillUnread | null {
  return (PREFILL_UNREAD as readonly string[]).includes(lastResult ?? "")
    ? (lastResult as PrefillUnread)
    : null;
}

/** The button's props from the page's hook (the set-up card and Paramètres › Boutique). */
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

/** The fields a patch touches that the proposal holds apart from the saved draft. */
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
