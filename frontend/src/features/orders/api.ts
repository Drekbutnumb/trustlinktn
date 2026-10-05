/**
 * Orders' calls (build map ORD-3…7, REV-2; contract `docs/contracts/section-7a-orders.md`): the
 * buyer's "Mes commandes" and one order with its answers; the store's list, one order, its actions,
 * the buyer's contact (each display logged and shown to the buyer).
 */
import { api, unwrap } from "@/lib/api";

const id = (orderId: string) => ({ path: { order_id: orderId } });

/* ---- the buyer ---- */

export function listMine(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/orders", { signal }));
}
export type MyOrderRow = Awaited<ReturnType<typeof listMine>>[number];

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
