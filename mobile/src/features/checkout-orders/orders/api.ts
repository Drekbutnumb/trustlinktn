import { api, unwrap } from "@/lib/api";

const id = (orderId: string) => ({ path: { order_id: orderId } });

export type MineQuery = {
  tab?: "all" | "to_do" | "waiting" | "on_the_way" | "done";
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

export function mySummary(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/orders/summary", { signal }));
}
export type MySummary = Awaited<ReturnType<typeof mySummary>>;

export function confirmMine(orderId: string) {
  return unwrap(api.POST("/api/v1/me/orders/{order_id}/confirm", { params: id(orderId) }));
}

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

export function issueReceipt(orderId: string) {
  return unwrap(api.POST("/api/v1/orders/{order_id}/receipt", { params: id(orderId) }));
}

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

export function openOrderConversation(orderId: string) {
  return unwrap(api.POST("/api/v1/me/conversations", { body: { order_id: orderId } }));
}

export async function getStoreFacts(slug: string, signal?: AbortSignal) {
  const page = await unwrap(
    api.GET("/api/v1/public/stores/{slug}", { params: { path: { slug } }, signal }),
  );
  return page.facts;
}
export type StoreFacts = Awaited<ReturnType<typeof getStoreFacts>>;

export function getBoard(
  query: { source?: "market" | "book"; governorate?: string },
  signal?: AbortSignal,
) {
  return unwrap(api.GET("/api/v1/me/store/orders/board", { params: { query }, signal }));
}
export type Board = Awaited<ReturnType<typeof getBoard>>;
export type BoardItem = Board["columns"][number]["items"][number];

export function createBookOrder(body: {
  buyer_phone: string;
  channel_code: string;
  items: { name: string; qty: number; unit_price: string }[];
}) {
  return unwrap(api.POST("/api/v1/orders", { body: body as never }));
}

export function lookupBuyer(phone: string) {
  return unwrap(api.POST("/api/v1/lookup/phone", { body: { phone } }));
}

export async function myProducts(signal?: AbortSignal) {
  const page = await unwrap(
    api.GET("/api/v1/me/store/products", { params: { query: { limit: 50 } as never }, signal }),
  );
  return (page.items as { id: string; name: string; price: string | null; status: string }[])
    .filter((p) => p.status === "published")
    .map(({ id, name, price }) => ({ id, name, price }));
}

export function setParcelPhoto(orderId: string, evidenceId: string) {
  return unwrap(
    api.PUT("/api/v1/me/store/orders/{order_id}/parcel-photo", {
      params: id(orderId),
      body: { evidence_id: evidenceId },
    }),
  );
}

export function fixTracking(orderId: string, tracking: string) {
  return unwrap(
    api.PATCH("/api/v1/me/store/orders/{order_id}/tracking", {
      params: id(orderId),
      body: { tracking },
    }),
  );
}

export function anotherDay(orderId: string, day: string, note?: string) {
  return unwrap(
    api.POST("/api/v1/me/orders/{order_id}/another-day", {
      params: id(orderId),
      body: { day, note: note || null } as never,
    }),
  );
}

export function storeCancel(orderId: string, reason: string) {
  return unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/cancel", {
      params: id(orderId),
      body: { reason } as never,
    }),
  );
}

export function refusedAtDoor(orderId: string) {
  return unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/refused", {
      params: id(orderId),
      body: {} as never,
    }),
  );
}

export function whatsappAgain(orderId: string) {
  return unwrap(api.GET("/api/v1/orders/{order_id}/whatsapp", { params: id(orderId) }));
}

export function writeReview(
  orderId: string,
  body: { stars: number; as_described: boolean; text: string; photo_media_ids: string[] },
) {
  return unwrap(
    api.POST("/api/v1/me/orders/{order_id}/review", { params: id(orderId), body: body as never }),
  );
}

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

export function setExpected(orderId: string, day: string) {
  return unwrap(
    api.PATCH("/api/v1/me/store/orders/{order_id}/expected", {
      params: id(orderId),
      body: { day },
    }),
  );
}
