// SYNCED FROM frontend/src/features/profile/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The buyer profile's calls (build map ACC-1, ACC-2; contract `docs/contracts/section-8a-store-profile.md`):
 * the public profile (reached by its nickname only), its posts, reviews and communities; her own
 * profile and its edits; her record and who looked; a store's view inside a confirmed order.
 */
import { api, unwrap } from "@/lib/api";

const nick = (nickname: string) => ({ path: { nickname } });

export function publicProfile(nickname: string, orderId?: string | null, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/profiles/{nickname}", {
      params: { ...nick(nickname), query: { order_id: orderId ?? undefined } },
      signal,
    }),
  );
}
type AnyProfile = Awaited<ReturnType<typeof publicProfile>>;
/** A buyer's profile (a store's nickname answers `{kind: "store", slug}` only: its page). */
export type PublicProfile = Exclude<AnyProfile, { kind: "store" }>;

export function profilePosts(nickname: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/profiles/{nickname}/posts", { params: nick(nickname), signal }),
  );
}
export function profileReviews(nickname: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/profiles/{nickname}/reviews", { params: nick(nickname), signal }),
  );
}
export function profileCommunities(nickname: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/profiles/{nickname}/communities", { params: nick(nickname), signal }),
  );
}

export function myProfile(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/profile", { signal }));
}
export type MyProfile = Awaited<ReturnType<typeof myProfile>>;

export function saveProfile(body: {
  bio?: string | null;
  tint_code?: string | null;
  switches?: { show_finished_orders?: boolean; show_governorate?: boolean };
}) {
  return unwrap(api.PATCH("/api/v1/me/profile", { body }));
}

export function myRecord(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/record", { signal }));
}
export type Record_ = Awaited<ReturnType<typeof myRecord>>;

export function recordViews(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/record/views", { signal }));
}
export type RecordView = Awaited<ReturnType<typeof recordViews>>["items"][number];
