/**
 * The home's calls (build map section 3, contract `docs/contracts/section-3-home.md`). Every call goes
 * through the typed client; errors are the shared `ApiError`.
 *
 * - the public disputes feed (`GET /public/disputes`), one thread for "Voir plus";
 * - the reader's marks: "pas intéressé" (and undo), "pourquoi je vois ça", follow a store.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";
import { scanReportHref } from "@/lib/routes";

import { FEED_PAGE } from "./data";
import type { FeedTab, PlatformFilter } from "./types";

type Schemas = components["schemas"];

export type DisputeCard = Schemas["DisputeCardOut"];
export type DisputeThread = Schemas["DisputeThreadOut"];

export interface FeedPage {
  items: DisputeCard[];
  next: string | null;
}

export async function getFeed(
  tab: FeedTab,
  platform: PlatformFilter,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<FeedPage> {
  const query = {
    tab,
    limit: FEED_PAGE,
    cursor: cursor ?? undefined,
    ...(platform === "delivery"
      ? { against: "company" as const }
      : platform === "all"
        ? {}
        : { platform }),
  };
  const page = await unwrap(api.GET("/api/v1/public/disputes", { params: { query }, signal }));
  return { items: page.items, next: page.next_cursor };
}

export function getThread(caseNumber: string, signal?: AbortSignal): Promise<DisputeThread> {
  return unwrap(
    api.GET("/api/v1/public/disputes/{case_number}", {
      params: { path: { case_number: caseNumber } },
      signal,
    }),
  );
}

// ---------- stores ----------

export type StoreCard = Schemas["StoreCardOut"];

/** Verified stores to follow (the opt-in directory, public). */
export async function getSuggestedStores(signal?: AbortSignal): Promise<StoreCard[]> {
  const list = await unwrap(api.GET("/api/v1/suggestions/stores", { signal }));
  return list.map((s) => s.store);
}

// ---------- communities ----------

export type PostCard = Schemas["PostCardOut"];
export type Community = Schemas["CommunityOut"];
export type CommunityTab = "for_you" | "latest" | "unanswered" | "following";

export async function getCommunityFeed(
  tab: CommunityTab,
  community: string | null,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<{ items: PostCard[]; next: string | null }> {
  const page = await unwrap(
    api.GET("/api/v1/feed", {
      params: {
        query: { tab, community: community ?? undefined, cursor: cursor ?? undefined, limit: 15 },
      },
      signal,
    }),
  );
  return { items: page.items, next: page.next_cursor ?? null };
}

export async function getCommunities(signal?: AbortSignal): Promise<Community[]> {
  return unwrap(api.GET("/api/v1/communities", { signal }));
}

/** The communities the reader follows (signed in). */
export function getMyCommunities(signal?: AbortSignal): Promise<MyCommunity[]> {
  return unwrap(api.GET("/api/v1/me/communities", { signal }));
}

/** Communities to discover (public), each with its plain reason. */
export async function getSuggestedCommunities(signal?: AbortSignal): Promise<Community[]> {
  const list = await unwrap(api.GET("/api/v1/suggestions/communities", { signal }));
  return list.map((s) => s.community);
}

export async function followCommunity(slug: string): Promise<void> {
  await unwrap(api.PUT("/api/v1/communities/{slug}/follow", { params: { path: { slug } } }));
}

export async function createPost(body: {
  community: string;
  kind: string;
  title: string;
  body: string;
}): Promise<PostCard> {
  return unwrap(api.POST("/api/v1/posts", { body }));
}

/** Toggle the reader's reaction on a post ("upvote" = Utile, "save" = Enregistrer). */
export async function reactToPost(postId: string, kind: "upvote" | "save" | "share", on: boolean) {
  const params = { path: { post_id: postId, kind } };
  return unwrap(
    on
      ? api.PUT("/api/v1/posts/{post_id}/reactions/{kind}", { params })
      : api.DELETE("/api/v1/posts/{post_id}/reactions/{kind}", { params }),
  );
}

/** What the hub's words find: verified stores, communities and posts (never people). */
export interface SearchResult {
  stores: { id: string; name: string; href: string }[];
  communities: { id: string; name: string }[];
  posts: { id: string; title: string; community: string }[];
}

export async function search(q: string, signal?: AbortSignal): Promise<SearchResult> {
  const out = await unwrap(api.GET("/api/v1/search", { params: { query: { q } }, signal }));
  return {
    stores: (out.stores?.items ?? []).map((s) => ({
      id: s.profile_id,
      name: s.display_name,
      href: scanReportHref(s.url),
    })),
    communities: (out.communities?.items ?? []).map((c) => ({ id: c.id, name: c.name })),
    posts: (out.posts?.items ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      community: p.community.name,
    })),
  };
}

export async function followStore(profileId: string, follow: boolean): Promise<void> {
  const params = { path: { profile_id: profileId } };
  await unwrap(
    follow
      ? api.PUT("/api/v1/stores/{profile_id}/follow", { params })
      : api.DELETE("/api/v1/stores/{profile_id}/follow", { params }),
  );
}

// ---------- the home's own endpoints (section 3) ----------

export type Todo = Schemas["TodoListOut"];
export type TodoItem = Schemas["TodoOut"];
export type Deadlines = Schemas["DeadlinesOut"];
export type WeekStats = Schemas["WeekStatsOut"];
export type StoreNews = Schemas["StoreNewsOut"];
export type StoreBriefOut = Schemas["StoreBriefOut"];
export type CommunityWeek = Schemas["CommunityWeekOut"];
export type Subject = Schemas["SubjectOut"];
export type ForYou = Schemas["ForYouOut"];
export type MyCommunity = Schemas["MyCommunityOut"];
export type HiddenPost = Schemas["HiddenPostOut"];

export function getTodo(signal?: AbortSignal): Promise<Todo> {
  return unwrap(api.GET("/api/v1/me/todo", { signal }));
}

export function getDeadlines(signal?: AbortSignal): Promise<Deadlines> {
  return unwrap(api.GET("/api/v1/me/deadlines", { params: { query: { days: 7 } }, signal }));
}

export function getWeekStats(signal?: AbortSignal): Promise<WeekStats> {
  return unwrap(api.GET("/api/v1/stats/week", { signal }));
}

export function getStoreNews(signal?: AbortSignal): Promise<StoreNews> {
  return unwrap(api.GET("/api/v1/me/following/stores/news", { signal }));
}

export function getStoreBrief(q: string): Promise<StoreBriefOut> {
  return unwrap(api.GET("/api/v1/lookup/store/brief", { params: { query: { q } } }));
}

export async function setNotInterested(caseNumber: string, on: boolean): Promise<void> {
  const params = { path: { case_number: caseNumber } };
  await unwrap(
    on
      ? api.POST("/api/v1/public/disputes/{case_number}/not-interested", { params })
      : api.DELETE("/api/v1/public/disputes/{case_number}/not-interested", { params }),
  );
}

export async function getWhy(caseNumber: string): Promise<Schemas["WhyReasonOut"][]> {
  const out = await unwrap(
    api.GET("/api/v1/public/disputes/{case_number}/why", {
      params: { path: { case_number: caseNumber } },
    }),
  );
  return out.reasons;
}

export async function getToursSeen(signal?: AbortSignal): Promise<string[]> {
  return (await unwrap(api.GET("/api/v1/me/tours", { signal }))).seen;
}

export async function markTourSeen(key: string): Promise<void> {
  await unwrap(api.PUT("/api/v1/me/tours/{key}", { params: { path: { key } } }));
}

export function getCommunityWeek(slug: string, signal?: AbortSignal): Promise<CommunityWeek> {
  return unwrap(api.GET("/api/v1/communities/{slug}/week", { params: { path: { slug } }, signal }));
}

export async function visitCommunity(slug: string): Promise<void> {
  await unwrap(api.POST("/api/v1/communities/{slug}/visit", { params: { path: { slug } } }));
}

export async function getSubjects(
  community: string | null,
  signal?: AbortSignal,
): Promise<Subject[]> {
  return unwrap(
    api.GET("/api/v1/communities/subjects", {
      params: { query: { community: community ?? undefined, days: 7 } },
      signal,
    }),
  );
}

export function getForYou(signal?: AbortSignal): Promise<ForYou> {
  return unwrap(api.GET("/api/v1/me/communities/for-you", { signal }));
}

export async function proposeCommunity(body: {
  name: string;
  description: string;
  reason: string;
}) {
  return unwrap(api.POST("/api/v1/communities/proposals", { body }));
}

export function getHiddenPosts(community: string, signal?: AbortSignal): Promise<HiddenPost[]> {
  return unwrap(api.GET("/api/v1/feed/hidden-posts", { params: { query: { community } }, signal }));
}

export async function pinPost(postId: string, on: boolean): Promise<void> {
  const params = { path: { post_id: postId } };
  await unwrap(
    on
      ? api.POST("/api/v1/posts/{post_id}/pin", { params })
      : api.DELETE("/api/v1/posts/{post_id}/pin", { params }),
  );
}

export async function hidePostAsAnimateur(postId: string, reasonCode: string): Promise<void> {
  await unwrap(
    api.POST("/api/v1/posts/{post_id}/animateur-hide", {
      params: { path: { post_id: postId } },
      body: { reason_code: reasonCode },
    }),
  );
}
