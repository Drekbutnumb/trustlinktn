import type { APIRequestContext } from "@playwright/test";

import { API_ORIGIN, demo } from "./fixtures";

export type Visitor = "guest" | "buyer" | "store" | "moderator";

export const VISITORS: Visitor[] = ["guest", "buyer", "store", "moderator"];

export const PERSONA: Record<Exclude<Visitor, "guest">, string> = {
  buyer: demo.personas.buyer,
  store: demo.personas.verifiedStoreOwner,
  moderator: demo.personas.moderator,
};

const DASH_TABS = [
  "today",
  "orders",
  "products",
  "inbox",
  "analysis",
  "market",
  "delivery",
  "reputation",
  "settings",
  "stock",
  "releases",
];
const SETTINGS = [
  "account",
  "privacy",
  "notifications",
  "delivery",
  "security",
  "tickets",
  "help",
  "shop",
  "selling",
];
const MOD = [
  "claims",
  "evidence",
  "appeals",
  "tickets",
  "users",
  "community",
  "market",
  "reviews",
  "stores",
  "buyer-reports",
  "identity",
  "ai",
  "system",
];

export type CrawlIds = { dispute: string | null; product: string | null; post: string | null };

export async function ids(request: APIRequestContext): Promise<CrawlIds> {
  const get = async (path: string) => (await request.get(`${API_ORIGIN}/api/v1${path}`)).json();
  const disputes = await get("/public/disputes?limit=1");
  const products = await get("/market/products?limit=1");
  const feed = await get("/feed?limit=5");
  const firstPost = (feed.items ?? []).find((x: { id?: string }) => x.id)?.id ?? null;
  return {
    dispute: disputes.items?.[0]?.case_number ?? disputes.items?.[0]?.id ?? null,
    product: products.items?.[0]?.id ?? null,
    post: firstPost as string | null,
  };
}

export function pagesFor(visitor: Visitor, id: CrawlIds): string[] {
  const open = [
    "/",
    "/home",
    "/check",
    "/market",
    "/stores/chic-store",
    "/profile/amira",
    ...(id.dispute ? [`/disputes/${id.dispute}`] : []),
    ...(id.product ? [`/products/${id.product}`] : []),
    ...(id.post ? [`/posts/${id.post}`] : []),
  ];
  if (visitor === "guest") return [...open, "/sign-in", "/sign-up"];
  if (visitor === "moderator")
    return [
      ...open.filter((p) => p !== "/" && p !== "/home" && p !== "/check" && p !== "/market"),
      "/moderation",
      ...MOD.map((s) => `/moderation/${s}`),
    ];
  const member = [
    ...open,
    "/disputes",
    "/disputes/new",
    "/orders",
    "/messages",
    "/saved",
    "/settings",
    ...SETTINGS.map((s) => `/settings/${s}`),
  ];
  if (visitor === "buyer") return [...member, "/checkout"];
  return [...member, "/setup", "/dashboard", ...DASH_TABS.map((t) => `/dashboard/${t}`)];
}
