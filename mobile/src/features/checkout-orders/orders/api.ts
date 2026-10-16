// SYNCED FROM frontend/src/features/checkout-orders/../orders/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Orders' calls (build map ORD-3…7, REV-2; contract `docs/contracts/section-7a-orders.md`): the
 * buyer's "Mes commandes" and one order with its answers; the store's list, one order, its actions,
 * the buyer's contact (each display logged and shown to the buyer).
 */
import { api, unwrap } from "@/lib/api";

const id = (orderId: string) => ({ path: { order_id: orderId } });

/* ---- the buyer ---- */

/** One page of "Mes commandes": a group (`tab`), a search (`q`), older than `before`. */
export type MineQuery = {
  tab?: "all" | "to_do" | "on_the_way" | "done";
  q?: string;
  before?: string;
  limit?: number;
};

export function listMine(query: MineQuery = {}, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/me/orders", {
      params: {
        query: {
          tab: query.tab,
          q: query.q?.trim() || undefined,
          before: query.before,
          limit: query.limit,
        },
      },
      signal,
    }),
  );
}
export type MyOrderRow = Awaited<ReturnType<typeof listMine>>[number];

/** The four facts above "Mes commandes" (every order, whatever the page shows). */
export function mySummary(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/orders/summary", { signal }));
}
export type MySummary = Awaited<ReturnType<typeof mySummary>>;

/** "Confirmer ma commande": an order a store typed for my number. */
export function confirmMine(orderId: string) {
  return unwrap(api.POST("/api/v1/me/orders/{order_id}/confirm", { params: id(orderId) }));
}

/** "Mon reçu": the receipt the store issued (its number, the PDF link, its public check). */
export function myReceipt(orderId: string) {
  return unwrap(api.GET("/api/v1/me/orders/{order_id}/receipt", { params: id(orderId) }));
}

export function getMine(orderId: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/orders/{order_id}", { params: id(orderId), signal }));
}
export type MyOrder = Awaited<ReturnType<typeof getMine>>;

export function cancelMine(orderId: string) {
  return unwrap(api.POST("/api/v1/me/orders/{order_id}/cancel", { params: id(orderId) }));
}
export function received(orderId: string) {
  return unwrap(api.POST("/api/v1/me/orders/{order_id}/received", { params: id(orderId) }));
}
export function notReceived(orderId: string) {
  return unwrap(api.POST("/api/v1/me/orders/{order_id}/not-received", { params: id(orderId) }));
}
export function asPictured(orderId: string, yes: boolean) {
  return unwrap(
    api.POST("/api/v1/me/orders/{order_id}/as-pictured", {
      params: id(orderId),
      body: { yes } as never,
    }),
  );
}
export function contest(orderId: string, reason: string) {
  return unwrap(
    api.POST("/api/v1/me/orders/{order_id}/contest", {
      params: id(orderId),
      body: { reason } as never,
    }),
  );
}

/* ---- the store ---- */

export type StoreTab = "all" | "to_do" | "on_the_way" | "done";

export function listStore(
  query: { tab: StoreTab; q?: string; cursor?: string | null },
  signal?: AbortSignal,
) {
  return unwrap(api.GET("/api/v1/me/store/orders", { params: { query }, signal }));
}
export type StoreOrders = Awaited<ReturnType<typeof listStore>>;
export type StoreOrderRow = StoreOrders["items"][number];

export function getStore(orderId: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/store/orders/{order_id}", { params: id(orderId), signal }));
}
export type StoreOrder = Awaited<ReturnType<typeof getStore>>;

type Action = "confirm" | "decline" | "ship" | "delivered" | "returned" | "not-picked-up";

export function storeAction(orderId: string, action: Action, body: Record<string, unknown> = {}) {
  return unwrap(
    api.POST(
      `/api/v1/me/store/orders/{order_id}/${action}` as "/api/v1/me/store/orders/{order_id}/confirm",
      {
        params: id(orderId),
        body: body as never,
      },
    ),
  );
}

/** "Reçu PDF": the store issues (or renders again) the numbered receipt of a confirmed order. */
export function issueReceipt(orderId: string) {
  return unwrap(api.POST("/api/v1/orders/{order_id}/receipt", { params: id(orderId) }));
}

/** "Note pour vous": the store's private note on the order (empty clears it). */
export function setNote(orderId: string, text: string) {
  return unwrap(
    api.PUT("/api/v1/me/store/orders/{order_id}/note", { params: id(orderId), body: { text } }),
  );
}

export function contact(orderId: string, field: "phone" | "address") {
  return unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/contact", {
      params: id(orderId),
      body: { field } as never,
    }),
  );
}

export function wentWell(orderId: string, yes: boolean) {
  return unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/went-well", {
      params: id(orderId),
      body: { yes } as never,
    }),
  );
}

export function confirmMany(ids: string[]) {
  return unwrap(api.POST("/api/v1/me/store/orders/confirm", { body: { ids } as never }));
}

export function packing(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/store/orders/packing", { signal }));
}

/** The order's conversation (MSG-1): opens it, or finds the one that exists. */
export function openOrderConversation(orderId: string) {
  return unwrap(api.POST("/api/v1/me/conversations", { body: { order_id: orderId } }));
}

/** The store's facts kept by TrustLinkTN (its public page), for the order's "La boutique" card. */
export async function getStoreFacts(slug: string, signal?: AbortSignal) {
  const page = await unwrap(
    api.GET("/api/v1/public/stores/{slug}", { params: { path: { slug } }, signal }),
  );
  return page.facts;
}
export type StoreFacts = Awaited<ReturnType<typeof getStoreFacts>>;

/** "Ma boutique › Commandes": the board, one column per step (Marché and order book together). */
export function getBoard(
  query: { source?: "market" | "book"; governorate?: string },
  signal?: AbortSignal,
) {
  return unwrap(api.GET("/api/v1/me/store/orders/board", { params: { query }, signal }));
}
export type Board = Awaited<ReturnType<typeof getBoard>>;
export type BoardItem = Board["columns"][number]["items"][number];

/** "Commande hors Marché": an order of the order book; the buyer confirms it on WhatsApp. */
export function createBookOrder(body: {
  buyer_phone: string;
  channel_code: string;
  items: { name: string; qty: number; unit_price: string }[];
}) {
  return unwrap(api.POST("/api/v1/orders", { body: body as never }));
}

/** "Vérifier" in the drawer: the buyer report a verified store gets for a full number (logged). */
export function lookupBuyer(phone: string) {
  return unwrap(api.POST("/api/v1/lookup/phone", { body: { phone } }));
}

/** The store's own products, for the drawer's product picker (published first). */
export async function myProducts(signal?: AbortSignal) {
  const page = await unwrap(
    api.GET("/api/v1/me/store/products", { params: { query: { limit: 50 } as never }, signal }),
  );
  return (page.items as { id: string; name: string; price: string | null; status: string }[])
    .filter((p) => p.status === "published")
    .map(({ id, name, price }) => ({ id, name, price }));
}

/** The photo of the packed parcel (private evidence the store uploaded), kept with the order. */
export function setParcelPhoto(orderId: string, evidenceId: string) {
  return unwrap(
    api.PUT("/api/v1/me/store/orders/{order_id}/parcel-photo", {
      params: id(orderId),
      body: { evidence_id: evidenceId },
    }),
  );
}

/** Correct the tracking number of a parcel on its way (the history keeps both). */
export function fixTracking(orderId: string, tracking: string) {
  return unwrap(
    api.PATCH("/api/v1/me/store/orders/{order_id}/tracking", {
      params: id(orderId),
      body: { tracking },
    }),
  );
}

/** "Je ne serai pas là": the buyer proposes another day; the store is told (it moves the day itself). */
export function anotherDay(orderId: string, day: string, note?: string) {
  return unwrap(
    api.POST("/api/v1/me/orders/{order_id}/another-day", {
      params: id(orderId),
      body: { day, note: note || null } as never,
    }),
  );
}

/** The store cancels a confirmed order (a reason code; the buyer is told, the stock comes back). */
export function storeCancel(orderId: string, reason: string) {
  return unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/cancel", {
      params: id(orderId),
      body: { reason } as never,
    }),
  );
}

/** "Refusé par l'acheteur": the parcel was refused at the door. */
export function refusedAtDoor(orderId: string) {
  return unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/refused", {
      params: id(orderId),
      body: {} as never,
    }),
  );
}

/** "Relancer sur WhatsApp": the confirmation message of an order-book order, sent again by the store. */
export function whatsappAgain(orderId: string) {
  return unwrap(api.GET("/api/v1/orders/{order_id}/whatsapp", { params: id(orderId) }));
}

/** "Noter la boutique": the review of a finished order (stars, "comme annoncé", a text, photos a
 * moderator checks before they show). One per order. */
export function writeReview(
  orderId: string,
  body: { stars: number; as_described: boolean; text: string; photo_media_ids: string[] },
) {
  return unwrap(
    api.POST("/api/v1/me/orders/{order_id}/review", { params: id(orderId), body: body as never }),
  );
}
export function myReview(orderId: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/orders/{order_id}/review", { params: id(orderId), signal }));
}

/** The order's conversation as drawn inside the order page: its newest messages and events, and
 * the conversation itself (closed or not). Only called when the order already has a message
 * (opening finds it; it never creates an empty one: the message box opens it with its first
 * message); with the conversation's id known (a refresh), it is read directly. */
export async function orderThread(orderId: string, signal?: AbortSignal, knownId?: string | null) {
  const id = knownId ?? ((await openOrderConversation(orderId)) as { id: string }).id;
  const out = await unwrap(
    api.GET("/api/v1/me/conversations/{conversation_id}", {
      params: { path: { conversation_id: id } },
      signal,
    }),
  );
  return { id, conversation: out.conversation, items: out.items };
}
export type ThreadItem = Awaited<ReturnType<typeof orderThread>>["items"][number];

/** The store sets the expected delivery day (it answers a proposed day; the buyer is told). */
export function setExpected(orderId: string, day: string) {
  return unwrap(
    api.PATCH("/api/v1/me/store/orders/{order_id}/expected", {
      params: id(orderId),
      body: { day },
    }),
  );
}
