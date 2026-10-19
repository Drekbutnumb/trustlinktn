import { orderHref, ROUTES, storeOrderHref } from "@/lib/routes";

import { FIRST_KINDS, KEEP_ERRORS, PICK_MAX, RECORDER_ERRORS } from "./web/data";
import { baseMime, hasRoom, packingAllowed } from "./web/rules";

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

export type PurchaseSource = "market" | "book" | "outside";

export function sourceOf(p: { order: { source: string } | null }): PurchaseSource {
  if (!p.order) return "outside";
  return p.order.source === "market" ? "market" : "book";
}

export function orderLinkOf(p: Pick<PurchaseShape, "side" | "order">): string | null {
  if (!p.order) return null;
  return p.side === "store" ? storeOrderHref(p.order.id) : orderHref(p.order.id);
}

export function disputeLinkOf(p: Pick<PurchaseShape, "id" | "side" | "order">): string {
  return p.order
    ? `${ROUTES.newClaim}?about=${p.side === "store" ? "buyer" : "store"}&order=${p.order.id}&proofs=${p.id}`
    : `${ROUTES.newClaim}?about=store&proofs=${p.id}`;
}

export function hasUsable(p: Pick<PurchaseShape, "files">): boolean {
  return p.files.some((f) => f.usable);
}

export function canFilmPurchase(
  p: Pick<PurchaseShape, "side" | "order" | "files" | "files_max">,
  packingStates: readonly string[],
): boolean {
  if (!hasRoom(p)) return false;
  if (p.side !== "store") return true;
  return p.order ? packingAllowed(p.order.status, packingStates) : false;
}

export function canFilmOrder(
  side: "buyer" | "store",
  status: string,
  packingStates: readonly string[],
): boolean {
  return side === "buyer" || packingAllowed(status, packingStates);
}

export function replacePurchase<T extends { id: string }>(list: readonly T[] | null, p: T): T[] {
  const all = list ?? [];
  return all.some((x) => x.id === p.id) ? all.map((x) => (x.id === p.id ? p : x)) : [p, ...all];
}

export function appendPurchases<T extends { id: string }>(
  list: readonly T[] | null,
  more: readonly T[],
): T[] {
  const all = list ?? [];
  return [...all, ...more.filter((p) => !all.some((x) => x.id === p.id))];
}

export function kindsInOrder(all: readonly string[] | null | undefined): string[] {
  const list = all && all.length ? [...all] : [...FIRST_KINDS];
  const first = FIRST_KINDS.filter((k) => list.includes(k)) as string[];
  return [...first, ...list.filter((k) => !first.includes(k))];
}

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

export function tunisToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(now);
}

export type KeepWord =
  { from: "keep"; key: string } | { from: "codes"; key: string } | { from: "generic" };

export function keepWordOf(code: string, inCodes: (code: string) => boolean): KeepWord {
  if ((KEEP_ERRORS as readonly string[]).includes(code)) return { from: "keep", key: code };
  if (inCodes(code)) return { from: "codes", key: code };
  return { from: "generic" };
}

export const PHONE_RECORDER_ERRORS = [
  "camera_denied",
  "no_recorder",
  "cancelled",
  "invalid_file_type",
] as const;

export type RecorderWord = { from: "app"; key: string } | { from: "web"; key: string };

export function recorderWordOf(reason: string): RecorderWord {
  if ((PHONE_RECORDER_ERRORS as readonly string[]).includes(reason))
    return { from: "app", key: reason };
  if ((RECORDER_ERRORS as readonly string[]).includes(reason)) return { from: "web", key: reason };
  return { from: "web", key: "generic" };
}

export function recordingMime(
  mime: string | null | undefined,
  allowed: readonly string[],
): string | null {
  const own = baseMime(mime ?? "");
  if (!own) return null;
  return allowed.some((a) => baseMime(a) === own) ? own : null;
}

interface PickShape {
  purchase: { id: string; order: { id: string } | null; store_url: string | null };
}

export function filesOfPurchase<T extends PickShape>(
  files: readonly T[],
  purchaseId: string,
  max: number = PICK_MAX,
): T[] {
  return files.filter((f) => f.purchase.id === purchaseId).slice(0, max);
}

export function storeLinkOf(files: readonly PickShape[]): string | null {
  return files.find((f) => !f.purchase.order)?.purchase.store_url ?? null;
}
