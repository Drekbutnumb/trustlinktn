import { API } from "./helpers";
import type { APIRequestContext } from "./pw";

export type Visitor = "guest" | "buyer" | "store";

export const VISITORS: Visitor[] = ["guest", "buyer", "store"];

export const PERSONA = { buyer: "buyer_amira", store: "chic_owner" } as const;

const DASH = [
  "orders",
  "products",
  "stock",
  "releases",
  "inbox",
  "delivery",
  "reputation",
  "analysis",
  "market",
  "settings",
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

export type ScreenIds = { dispute: string | null; product: string | null; post: string | null };

export async function ids(request: APIRequestContext): Promise<ScreenIds> {
  const get = async (path: string) => (await request.get(`${API}/api/v1${path}`)).json();
  const disputes = await get("/public/disputes?limit=1");
  const products = await get("/market/products?limit=1");
  const feed = await get("/feed?limit=5");
  return {
    dispute: disputes.items?.[0]?.case_number ?? disputes.items?.[0]?.id ?? null,
    product: products.items?.[0]?.id ?? null,
    post: (feed.items ?? []).find((x: { id?: string }) => x.id)?.id ?? null,
  };
}

export function screensFor(v: Visitor, id: ScreenIds): string[] {
  const open = [
    "/home",
    "/check",
    "/communities",
    "/market",
    "/stores/chic-store",
    "/profile/amira",
    "/assistant",
    "/stores",
    "/rules",
    "/privacy",
    "/help",
    ...(id.dispute ? [`/disputes/${id.dispute}`] : []),
    ...(id.product ? [`/products/${id.product}`] : []),
    ...(id.post ? [`/posts/${id.post}`] : []),
  ];
  if (v === "guest") return [...open, "/profile", "/sign-in", "/sign-up"];
  const member = [
    ...open,
    "/profile",
    "/claim",
    "/disputes",
    "/notifications",
    "/orders",
    "/proofs",
    "/messages",
    "/saved",
    "/settings",
    ...SETTINGS.map((s) => `/settings/${s}`),
  ];
  return v === "buyer"
    ? [...member, "/checkout"]
    : [...member, "/setup", "/dashboard", ...DASH.map((t) => `/dashboard/${t}`)];
}
