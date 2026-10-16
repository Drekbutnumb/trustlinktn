// SYNCED FROM frontend/src/features/dashboard-b/../dashboard/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * "Ma boutique" › Aujourd'hui, Livraison, Réputation, Réglages (build map section 9a; contract
 * `docs/contracts/section-9a-dashboard.md`). The answers' shapes are written here as the contract
 * gives them; the store's own data only, never a buyer's phone or address.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type Named = { code: string; name: unknown };

export type TaskKind =
  | "order_to_confirm"
  | "order_to_ship"
  | "dispute_to_answer"
  | "question"
  | "review_to_answer"
  | "order_finished"
  | "low_stock"
  | "call_before";

export interface Task {
  key: string;
  kind: TaskKind;
  deadline: string | null;
  order?: {
    id: string;
    reference: string;
    total: string | number;
    governorate?: Named | null;
    first_product?: { id: string; name: string } | null;
    lines?: number;
  } | null;
  claim?: { id: string; case_number: string | null; title?: unknown } | null;
  question?: {
    comment_id: string;
    product: { id: string; name: string };
    author_nickname: string | null;
    text: string;
  } | null;
  review?: { rating_id: string; order_reference: string | null; text: string | null } | null;
  product?: { id: string; name: string; stock_left: number; days_left: number | null } | null;
  /** "Rappeler demain" is offered (a kind without a hard deadline). */
  snoozable?: boolean;
}

export interface Today {
  now: string;
  groups: { key: "tonight" | "tomorrow" | "anytime"; tasks: Task[] }[];
  tiles: { to_confirm: number; to_ship: number; to_answer: number; questions: number };
  /** Tasks the owner put off until tomorrow morning (out of the groups). */
  snoozed?: number;
  snoozed_until?: string | null;
}

export const getToday = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/today", { signal })) as unknown as Promise<Today>;

export const wentWell = (orderId: string) =>
  unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/went-well", {
      params: { path: { order_id: orderId } },
      body: { yes: true } as never,
    }),
  );

/* ---- Livraison ---- */

export interface Board {
  carriers: {
    code: string;
    name: string;
    in_transit: number;
    delivered_unpaid: number;
    cash_waiting: string | number;
    cash_waiting_over: string | number;
  }[];
  transit: {
    order_id: string;
    reference: string;
    carrier: { code: string; name: string } | null;
    governorate: Named | null;
    shipped_at: string;
    days: number;
  }[];
  returns: {
    order_id: string;
    reference: string;
    governorate: Named | null;
    returned_at: string | null;
    return_received_at: string | null;
    came_back: boolean;
  }[];
  cash: {
    waiting: string | number;
    waiting_over: string | number;
    paid_back_30_days: string | number;
    currency: string;
    /** the parcels whose cash is waiting, oldest first */
    orders: {
      order_id: string;
      reference: string;
      carrier: { code: string; name: string } | null;
      amount: string | number;
      delivered_at: string | null;
      days: number;
    }[];
  };
}

export const getBoard = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/delivery/board", { signal })) as unknown as Promise<Board>;

export const markRemitted = (orderId: string) =>
  unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/remitted", {
      params: { path: { order_id: orderId } },
      body: {} as never,
    }),
  );

export const markCameBack = (orderId: string) =>
  unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/came-back", {
      params: { path: { order_id: orderId } },
    }),
  );

export const getDelivery = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/delivery", { signal }));

/* ---- Réputation ---- */

export interface Reputation {
  public: { tier: unknown; facts: Record<string, unknown> };
  months: {
    month: string;
    orders_finished: number;
    went_well: number;
    as_pictured_yes: number;
    as_pictured_no: number;
    disputes_opened: number;
    disputes_answered: number;
    disputes_resolved: number;
  }[];
  disputes: {
    claim_id: string;
    case_number: string | null;
    title: unknown;
    public_state: string | null;
    status: string;
    answered: boolean;
    /** the turn to write is the store's */
    to_answer: boolean;
    deadline: string | null;
    opened_at: string;
  }[];
  reviews: {
    rating_id: string;
    order_reference: string | null;
    text: string | null;
    created_at: string;
    replied: boolean;
    reply_text: string | null;
    // the review as drawn (REV-1) or the older four marks
    shape: "review" | "criteria";
    stars: number;
    as_described: boolean | null;
    photos: { url: string; thumb_url: string | null }[];
    useful_count: number;
  }[];
  cards: unknown[];
}

export const getReputation = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/reputation", { signal })) as unknown as Promise<Reputation>;

export const replyToReview = (ratingId: string, text: string) =>
  unwrap(
    api.POST("/api/v1/ratings/{rating_id}/reply", {
      params: { path: { rating_id: ratingId } },
      body: { text } as never,
    }),
  );

/* ---- Réglages ---- */

export interface Rules {
  auto_confirm_in_stock: boolean;
  message_on_ship: boolean;
  call_before: Named[];
  photo_before_ship: boolean;
  weekly_summary: boolean;
  /** "Réponse automatique la nuit" (holes 2026-10-16). */
  night_reply?: boolean;
}

export const getRules = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/rules", { signal })) as unknown as Promise<Rules>;

export const saveRules = (body: {
  auto_confirm_in_stock?: boolean;
  message_on_ship?: boolean;
  call_before?: string[];
  photo_before_ship?: boolean;
  weekly_summary?: boolean;
  preparation_default?: string;
  night_reply?: boolean;
}) =>
  unwrap(api.PUT("/api/v1/me/store/rules", { body: body as never })) as unknown as Promise<Rules>;

export const listReplies = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/ready-replies", { signal }));
export const addReply = (body: { title: string; body: string }) =>
  unwrap(api.POST("/api/v1/me/store/ready-replies", { body: body as never }));
export const removeReply = (id: string) =>
  unwrap(
    api.DELETE("/api/v1/me/store/ready-replies/{reply_id}", {
      params: { path: { reply_id: id } },
    }),
  );

export const getDetails = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/details", { signal }));
export const saveDetails = (body: Record<string, unknown>) =>
  unwrap(api.PATCH("/api/v1/me/store/details", { body: body as never }));

/** The 24 governorates (codes, names in three languages), from the stores reference. */
export const storeReference = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/reference/stores", { signal }));

/** The store's own settings (8b-2): its slug for "Voir ma page publique". */
export const getStoreSettings = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/settings", { signal }));

/** The top of Aujourd'hui (numbers only). */
export const getGlance = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/today/glance", { signal }));
export type Glance = Awaited<ReturnType<typeof getGlance>>;

export const confirmOrder = (orderId: string) =>
  unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/confirm", {
      params: { path: { order_id: orderId } },
    }),
  );

/** "Refuser : plus en stock" (a reason code of the setting `order_decline_reasons`). */
export const declineOutOfStock = (orderId: string) =>
  unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/decline", {
      params: { path: { order_id: orderId } },
      body: { reason: "out_of_stock" },
    }),
  );

/** The delivery companies with their public numbers (all stores' parcels, never one store's). */
export const listCarriers = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/lookup/carriers", { signal }));
export type CarrierRow = Awaited<ReturnType<typeof listCarriers>>[number];

/** The store's pages and their ownership proof (the code put on each page). */
export const listChallenges = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/ownership-challenges", { signal }));

/* ---- 9b (contract `docs/contracts/section-9b-dashboard.md`); shapes written as the contract gives them ---- */

type N = string | number;
type Name = { code: string; name: unknown };

export interface Analysis {
  days: number;
  losses: {
    sent: number;
    returned: number;
    fees_lost: N;
    currency: string;
    by_governorate: (Name & { sent: number; returned: number })[];
    reasons: { code: string; n: number }[];
    call_rule_on: string[];
  };
  sells: {
    product_id: string;
    name: string;
    views: number | null;
    opens: number | null;
    saves: number;
    orders: number;
    rate: number | null;
    under_five: boolean;
  }[];
  pictured: {
    yes: number;
    no: number;
    products: { product_id: string; name: string; yes: number; no: number }[];
  };
  carriers: {
    code: string;
    name: string;
    parcels: number;
    returned: number;
    days_median: number | null;
  }[];
  per_day: { day: string; orders: number; previous: number }[];
  hours: { hour: number; orders: number }[];
}
export const getAnalysis = (days: number, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/me/store/analysis", { params: { query: { days } as never }, signal }),
  ) as unknown as Promise<Analysis>;

export interface Audience {
  days: number;
  people: number;
  views: number;
  interactions: number;
  followers: number;
  deltas: {
    people: number | null;
    views: number | null;
    interactions: number | null;
    followers: number | null;
  };
  places: {
    place: string;
    people: number | null;
    views: number | null;
    opens: number | null;
    under_five: boolean;
  }[];
  governorates: (Name & { people: number | null; under_five: boolean })[];
  hours: { hour: number; views: number }[];
  actions: { kind: string; n: number }[];
  posts: { post_id: string; title: string; views: number; reactions: number; comments: number }[];
}
export const getAudience = (days: number, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/me/store/audience", { params: { query: { days } as never }, signal }),
  ) as unknown as Promise<Audience>;

export interface MarketBoard {
  prices: {
    product_id: string;
    name: string;
    price: N;
    close: {
      product_id: string;
      name: string;
      store: { name: string; slug: string | null };
      price: N;
    }[];
    median: N | null;
    position: "below" | "around" | "above" | null;
    n: number;
  }[];
  demand: {
    searches: { q: string; n: number }[];
    empty: { q: string; n: number }[];
    sold_out: {
      product_id: string;
      name: string;
      options: Record<string, string>;
      waiting: number;
    }[];
    saves: { category: Name; n: number }[];
  };
  tags: {
    tag: string;
    mine: number;
    market: number;
    trend: { searches: number; previous: number; percent: number | null };
  }[];
}
export const getMarketBoard = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/market", { signal })) as unknown as Promise<MarketBoard>;

export interface Watch {
  stores: { profile_id: string; name: string; slug: string | null; since: string }[];
  events: {
    store: { name: string; slug: string | null };
    product: { id: string; name: string };
    kind: "added" | "price_changed" | "back_in_stock" | "sold_out";
    from: N | null;
    to: N | null;
    at: string;
    close_to: string[];
  }[];
}
export const getWatch = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/watch", { signal })) as unknown as Promise<Watch>;

export interface StockBoard {
  products: {
    product_id: string;
    name: string;
    total: number;
    forecast_14d: number;
    cells: {
      options: Record<string, string>;
      stock: number;
      sold_14d: number;
      days_left: number | null;
      waiting: number;
    }[];
  }[];
}
export const getStock = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/stock", { signal })) as unknown as Promise<StockBoard>;
export const receiveStock = (
  productId: string,
  cells: { options: Record<string, string>; quantity: number }[],
) =>
  unwrap(
    api.POST("/api/v1/me/store/products/{product_id}/reception", {
      params: { path: { product_id: productId } },
      body: { cells } as never,
    }),
  );

export interface Releases {
  upcoming: { product_id: string; name: string; publish_at: string }[];
  recent: {
    product_id: string;
    name: string;
    published_at: string;
    views_7d: number;
    orders_7d: number;
    saves_7d: number;
  }[];
}
export const getReleases = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/releases", { signal })) as unknown as Promise<Releases>;

/** "Vous et votre catégorie" (Marché › Prix): my reply time, delivery days and "comme sur la photo"
 * against the median of my category's stores (no other store named; under 5 stores: no median). */
export const getBench = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/market/bench", { signal }));
export type Bench = Awaited<ReturnType<typeof getBench>>;

/** Questions asked often about my products, proposed as lines of my FAQ (Réglages › Réponses). */
export const faqProposals = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/faq-proposals", { signal }));
export type FaqProposal = Awaited<ReturnType<typeof faqProposals>>[number];
export const acceptFaq = (key: string, answer: string) =>
  unwrap(
    api.POST("/api/v1/me/store/faq-proposals/{key}/accept", {
      params: { path: { key } },
      body: { answer } as never,
    }),
  );
export const dismissFaq = (key: string) =>
  unwrap(api.POST("/api/v1/me/store/faq-proposals/{key}/dismiss", { params: { path: { key } } }));

/** The option axes and their values' words (Stock names its cells as the product window does). */
export const optionAxes = async (signal?: AbortSignal) =>
  (await unwrap(api.GET("/api/v1/reference/catalogue", { signal }))).option_axes;

/** The preparation delays a store can choose (lookup `preparation_delays`, the catalogue reference). */
export const preparationDelays = async (signal?: AbortSignal) =>
  (await unwrap(api.GET("/api/v1/reference/catalogue", { signal }))).preparation_delays;

/** Réputation › Avis, filtered and sorted (all / with a photo / "pas comme annoncé"; newest / most useful). */
export const reputationReviews = (
  query: { filter: "all" | "photos" | "not_as_described"; sort: "newest" | "useful" },
  signal?: AbortSignal,
) =>
  unwrap(
    api.GET("/api/v1/me/store/reputation/reviews", { params: { query }, signal }),
  ) as unknown as Promise<{
    counts: { all: number; photos: number; not_as_described: number };
    items: Reputation["reviews"];
    next_cursor: string | null;
  }>;

/* ---- "Ma boutique › Messages": one inbox (DSH-3) ---- */

type Schemas = components["schemas"];

export type Inbox = Schemas["InboxPageOut"];
export type InboxItem = Inbox["items"][number];
type ThreadRaw = Schemas["InboxThreadOut"];

/** One thread as the screen shows it: the messages, the context, whether it can be answered. */
export interface InboxThread {
  title: string | null;
  kind: ThreadRaw["kind"];
  public: boolean;
  canAnswer: boolean;
  blocked: string | null;
  conversationId: string | null;
  messages: { mine: boolean; who: string | null; at: string; text: string }[];
  product: { id: string; name: string; price: string | null; photo_url: string | null } | null;
  order: {
    id: string;
    reference: string;
    status: string;
    status_name: Record<string, string> | string | null;
    total: string;
  } | null;
}

export function getInbox(
  query: { filter: "all" | "todo" | "order" | "question" | "review"; cursor?: string | null },
  signal?: AbortSignal,
) {
  return unwrap(api.GET("/api/v1/me/store/inbox", { params: { query }, signal }));
}

function threadOf(r: ThreadRaw): InboxThread {
  const photo = r.product?.photo as { url?: string; thumb_url?: string | null } | null | undefined;
  return {
    title: r.title ?? null,
    kind: r.kind,
    public: r.public,
    canAnswer: r.can_answer,
    blocked: r.blocked_code ?? null,
    conversationId: r.refs?.conversation_id ?? null,
    messages: r.messages
      .filter((m) => !m.removed && !m.hidden)
      .map((m) => ({ mine: m.mine, who: m.who ?? null, at: m.at, text: m.text ?? "" })),
    product: r.product
      ? {
          id: r.product.id,
          name: r.product.name,
          price: (r.product.price as string | null) ?? null,
          photo_url: photo?.thumb_url ?? photo?.url ?? null,
        }
      : null,
    order: r.order
      ? {
          id: r.order.id,
          reference: r.order.reference,
          status: r.order.status,
          status_name: (r.order.status_name as Record<string, string> | string | null) ?? null,
          total: String(r.order.total),
        }
      : null,
  };
}

/** One thread; an order's conversation is marked read once the store opened it. */
export async function getInboxThread(key: string, signal?: AbortSignal): Promise<InboxThread> {
  const r = await unwrap(
    api.GET("/api/v1/me/store/inbox/{key}", { params: { path: { key } }, signal }),
  );
  const thread = threadOf(r);
  if (thread.conversationId)
    void api
      .POST("/api/v1/me/conversations/{conversation_id}/read", {
        params: { path: { conversation_id: thread.conversationId } },
      })
      .catch(() => undefined);
  return thread;
}

export async function answerInbox(key: string, text: string): Promise<InboxThread> {
  return threadOf(
    await unwrap(
      api.POST("/api/v1/me/store/inbox/{key}/answer", {
        params: { path: { key } },
        body: { text },
      }),
    ),
  );
}

/** A proposed answer (the store's FAQ, a ready reply, its delivery fees; AI only with a key). */
export const draftInbox = (key: string) =>
  unwrap(api.POST("/api/v1/me/store/inbox/{key}/draft", { params: { path: { key } } }));

/* ---- holes 2026-10-16 (package "ma-boutique-products-and-tabs") ---- */

/** Réputation › Avis, the next page ("Voir plus"): the same filter and sort as the first one. */
export const reputationReviewsMore = (
  query: {
    filter: "all" | "photos" | "not_as_described";
    sort: "newest" | "useful";
    cursor: string;
  },
  signal?: AbortSignal,
) =>
  unwrap(
    api.GET("/api/v1/me/store/reputation/reviews", { params: { query }, signal }),
  ) as unknown as ReturnType<typeof reputationReviews>;

/* ---- the trust card ---- */

export type TrustCard = Schemas["CardOut"];

/** "Créer ma carte": one card per store (made again: the same one). */
export const createCard = () =>
  unwrap(api.POST("/api/v1/stores/cards", { body: {} })) as Promise<TrustCard>;

/** "Retirer": the link stops working (and the store leaves the suggestions and the search). */
export const revokeCard = (cardId: string) =>
  unwrap(api.DELETE("/api/v1/stores/cards/{card_id}", { params: { path: { card_id: cardId } } }));

/** The card's images: the QR (for the bio), the square post, the vertical story (PNG). */
export const CARD_IMAGES = ["qr", "post", "story"] as const;
export type CardImage = (typeof CARD_IMAGES)[number];

export async function cardImage(slug: string, kind: CardImage): Promise<Blob> {
  const params = { path: { slug } };
  const call =
    kind === "qr"
      ? api.GET("/api/v1/public/cards/{slug}/qr.png", { params, parseAs: "blob" })
      : kind === "post"
        ? api.GET("/api/v1/public/cards/{slug}/post.png", { params, parseAs: "blob" })
        : api.GET("/api/v1/public/cards/{slug}/story.png", { params, parseAs: "blob" });
  return (await unwrap(call)) as unknown as Blob;
}

/* ---- Aujourd'hui: "Rappeler demain", "Les remettre" ---- */

export const snoozeTask = (key: string) =>
  unwrap(
    api.POST("/api/v1/me/store/today/tasks/{task_key}/snooze", {
      params: { path: { task_key: key } },
    }),
  );

export const restoreTasks = () => unwrap(api.DELETE("/api/v1/me/store/today/snoozes"));

/* ---- Réglages: the Monday summary, holidays, the pause, ready replies ---- */

export const weeklyPreview = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/weekly-summary/preview", { signal }));
export type WeeklyPreview = Awaited<ReturnType<typeof weeklyPreview>>;

export type StoreSettings = Schemas["StoreSettingsOut"];

export const planHolidays = (firstDay: string, lastDay: string) =>
  unwrap(
    api.PUT("/api/v1/me/store/holidays", { body: { first_day: firstDay, last_day: lastDay } }),
  );
export const cancelHolidays = () => unwrap(api.DELETE("/api/v1/me/store/holidays"));
export const pauseStore = () => unwrap(api.POST("/api/v1/me/store/pause"));
export const resumeStore = () => unwrap(api.POST("/api/v1/me/store/resume"));

export const updateReply = (id: string, body: { title: string; body: string }) =>
  unwrap(
    api.PATCH("/api/v1/me/store/ready-replies/{reply_id}", {
      params: { path: { reply_id: id } },
      body,
    }),
  );

/* ---- Marché › Veille: follow a verified store ---- */

export type DirectoryStore = Schemas["StoreCardOut"];

/** Verified stores by handle or link part (the opt-in directory: stores with a trust card). */
export const findStores = (q: string, signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/directory/stores", { params: { query: { q, limit: 8 } }, signal }));

export const followStore = (profileId: string) =>
  unwrap(
    api.PUT("/api/v1/stores/{profile_id}/follow", { params: { path: { profile_id: profileId } } }),
  );
export const unfollowStore = (profileId: string) =>
  unwrap(
    api.DELETE("/api/v1/stores/{profile_id}/follow", {
      params: { path: { profile_id: profileId } },
    }),
  );
