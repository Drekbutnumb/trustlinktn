/**
 * The phone's own pure rules for "Mes preuves" (tested in `__tests__/logic.test.ts`). The website's
 * rules (the recorder's steps, the clock, the fingerprint, a purchase's name, the picker's groups)
 * come from `./web/rules` (synced); here only what the website keeps inside its components: where a
 * card's links lead, when a purchase can be filmed, which words an error gets, the video's type,
 * the list kept up to date, and what a claim takes from a purchase.
 */
import { orderHref, ROUTES, storeOrderHref } from "@/lib/routes";

import { FIRST_KINDS, KEEP_ERRORS, PICK_MAX, RECORDER_ERRORS } from "./web/data";
import { baseMime, hasRoom, packingAllowed } from "./web/rules";

/* ---------------------------------------------------------------- a purchase's card */

interface OrderRef {
  id: string;
  reference: string;
  source: string;
  status: string;
}

interface PurchaseShape {
  id: string;
  side: "buyer" | "store";
  order: OrderRef | null;
  files: readonly { usable: boolean }[];
  files_max: number;
}

/** Where a purchase comes from (the card's kicker, `proofs.card.source.*`). */
export type PurchaseSource = "market" | "book" | "outside";

export function sourceOf(p: { order: { source: string } | null }): PurchaseSource {
  if (!p.order) return "outside";
  return p.order.source === "market" ? "market" : "book";
}

/** "Voir la commande": the order, in the store's view for "Mes envois" (website `?as=store`). */
export function orderLinkOf(p: Pick<PurchaseShape, "side" | "order">): string | null {
  if (!p.order) return null;
  return p.side === "store" ? storeOrderHref(p.order.id) : orderHref(p.order.id);
}

/**
 * "Ouvrir un litige avec ces preuves": the claim window about the other side, with the order when
 * there is one, its files coming in at once (`?proofs=<purchase>`, the website's link).
 */
export function disputeLinkOf(p: Pick<PurchaseShape, "id" | "side" | "order">): string {
  return p.order
    ? `${ROUTES.newClaim}?about=${p.side === "store" ? "buyer" : "store"}&order=${p.order.id}&proofs=${p.id}`
    : `${ROUTES.newClaim}?about=store&proofs=${p.id}`;
}

/** A file of the purchase may still join a claim (the dispute link shows then). */
export function hasUsable(p: Pick<PurchaseShape, "files">): boolean {
  return p.files.some((f) => f.usable);
}

/**
 * "Filmer le déballage" / "Filmer l'emballage" on a card: room for one more file; a store films
 * an order's packing only while it is packed (`packing_order_states`).
 */
export function canFilmPurchase(
  p: Pick<PurchaseShape, "side" | "order" | "files" | "files_max">,
  packingStates: readonly string[],
): boolean {
  if (!hasRoom(p)) return false;
  if (p.side !== "store") return true;
  return p.order ? packingAllowed(p.order.status, packingStates) : false;
}

/** The order page's block: the buyer films her unboxing, the store its packing while packed. */
export function canFilmOrder(
  side: "buyer" | "store",
  status: string,
  packingStates: readonly string[],
): boolean {
  return side === "buyer" || packingAllowed(status, packingStates);
}

/** One purchase changed: replaced where it is, else first (a new purchase). */
export function replacePurchase<T extends { id: string }>(list: readonly T[] | null, p: T): T[] {
  const all = list ?? [];
  return all.some((x) => x.id === p.id) ? all.map((x) => (x.id === p.id ? p : x)) : [p, ...all];
}

/** The next page after the ones shown, without a purchase twice. */
export function appendPurchases<T extends { id: string }>(
  list: readonly T[] | null,
  more: readonly T[],
): T[] {
  const all = list ?? [];
  return [...all, ...more.filter((p) => !all.some((x) => x.id === p.id))];
}

/* ---------------------------------------------------------------- keeping files */

/** The kinds offered when a file is kept: the usual ones first, then the reference's order. */
export function kindsInOrder(all: readonly string[] | null | undefined): string[] {
  const list = all && all.length ? [...all] : [...FIRST_KINDS];
  const first = FIRST_KINDS.filter((k) => list.includes(k)) as string[];
  return [...first, ...list.filter((k) => !first.includes(k))];
}

/**
 * "Garder": a purchase outside the platform needs its store link or a few words (files may come
 * later); files added to a purchase or an order need one file ready. Never while one still goes up.
 */
export function canKeep(input: {
  outside: boolean;
  store: string;
  label: string;
  ready: number;
  sending: boolean;
}): boolean {
  if (input.sending) return false;
  if (input.outside) return input.store.trim() !== "" || input.label.trim() !== "";
  return input.ready > 0;
}

/** Today in Tunisia (`YYYY-MM-DD`), the latest day a purchase can carry. */
export function tunisToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(now);
}

/** Where a word of the keep sheet comes from: its own (`proofs.keep.errors.*`) or the codes'. */
export type KeepWord =
  { from: "keep"; key: string } | { from: "codes"; key: string } | { from: "generic" };

export function keepWordOf(code: string, inCodes: (code: string) => boolean): KeepWord {
  if ((KEEP_ERRORS as readonly string[]).includes(code)) return { from: "keep", key: code };
  if (inCodes(code)) return { from: "codes", key: code };
  return { from: "generic" };
}

/* ---------------------------------------------------------------- the recorder */

/**
 * Reasons only the phone has (its camera, not a browser's): the app's words
 * (`app.proofs.recorder.errors.*`), before the website's.
 */
export const PHONE_RECORDER_ERRORS = [
  "camera_denied",
  "no_recorder",
  "cancelled",
  "invalid_file_type",
] as const;

/**
 * Which words a recorder's error gets: the phone's own, then the website's
 * (`proofs.recorder.errors.*`), else the website's generic line (as the website does for
 * `recording_used`, `recording_not_found`, `invalid_purpose`, `target_required`...).
 */
export type RecorderWord = { from: "app"; key: string } | { from: "web"; key: string };

export function recorderWordOf(reason: string): RecorderWord {
  if ((PHONE_RECORDER_ERRORS as readonly string[]).includes(reason))
    return { from: "app", key: reason };
  if ((RECORDER_ERRORS as readonly string[]).includes(reason)) return { from: "web", key: reason };
  return { from: "web", key: "generic" };
}

/**
 * The type a recording goes up with: the video's own type when the session takes it
 * (`mimes`, the server's `recording_mimes`), else null (the phone said something else: an
 * iPhone's QuickTime film).
 */
export function recordingMime(
  mime: string | null | undefined,
  allowed: readonly string[],
): string | null {
  const own = baseMime(mime ?? "");
  if (!own) return null;
  return allowed.some((a) => baseMime(a) === own) ? own : null;
}

/* ---------------------------------------------------------------- a claim from a purchase */

interface PickShape {
  purchase: { id: string; order: { id: string } | null; store_url: string | null };
}

/** The files a claim takes from a purchase (`?proofs=`): its usable files, ten at most. */
export function filesOfPurchase<T extends PickShape>(
  files: readonly T[],
  purchaseId: string,
  max: number = PICK_MAX,
): T[] {
  return files.filter((f) => f.purchase.id === purchaseId).slice(0, max);
}

/** A purchase outside the platform names its store by its link: it fills the claim's target. */
export function storeLinkOf(files: readonly PickShape[]): string | null {
  return files.find((f) => !f.purchase.order)?.purchase.store_url ?? null;
}
