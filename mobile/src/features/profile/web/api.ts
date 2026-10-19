import { api, nicknameAvailable, unwrap } from "@/lib/api";

const nick = (nickname: string) => ({ path: { nickname } });
const paged = (cursor?: string | null) => ({ cursor: cursor ?? undefined });

export function publicProfile(nickname: string, orderId?: string | null, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/profiles/{nickname}", {
      params: { ...nick(nickname), query: { order_id: orderId ?? undefined } },
      signal,
    }),
  );
}
type AnyProfile = Awaited<ReturnType<typeof publicProfile>>;
export type PublicProfile = Exclude<AnyProfile, { kind: "store" }>;

export function profilePosts(nickname: string, signal?: AbortSignal, cursor?: string | null) {
  return unwrap(
    api.GET("/api/v1/public/profiles/{nickname}/posts", {
      params: { ...nick(nickname), query: paged(cursor) },
      signal,
    }),
  );
}
export function profileReviews(nickname: string, signal?: AbortSignal, cursor?: string | null) {
  return unwrap(
    api.GET("/api/v1/public/profiles/{nickname}/reviews", {
      params: { ...nick(nickname), query: paged(cursor) },
      signal,
    }),
  );
}
export function profileCommunities(nickname: string, signal?: AbortSignal, cursor?: string | null) {
  return unwrap(
    api.GET("/api/v1/public/profiles/{nickname}/communities", {
      params: { ...nick(nickname), query: paged(cursor) },
      signal,
    }),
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

export function recordViews(signal?: AbortSignal, cursor?: string | null) {
  return unwrap(api.GET("/api/v1/me/record/views", { params: { query: paged(cursor) }, signal }));
}
export type RecordView = Awaited<ReturnType<typeof recordViews>>["items"][number];

export function myPosts(signal?: AbortSignal, cursor?: string | null) {
  return unwrap(api.GET("/api/v1/me/posts", { params: { query: paged(cursor) }, signal }));
}
export function myComments(signal?: AbortSignal, cursor?: string | null) {
  return unwrap(api.GET("/api/v1/me/comments", { params: { query: paged(cursor) }, signal }));
}
export async function postReason(postId: string, signal?: AbortSignal): Promise<string | null> {
  const post = await unwrap(
    api.GET("/api/v1/posts/{post_id}", { params: { path: { post_id: postId } }, signal }),
  );
  return post.removal_reason ?? null;
}

export function mySettings(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/settings", { signal }));
}
export function saveNickname(nickname: string) {
  return unwrap(api.PATCH("/api/v1/me/settings", { body: { nickname } }));
}
export { nicknameAvailable };

export function hideAccount(nickname: string) {
  return unwrap(api.POST("/api/v1/me/hidden-accounts", { body: { nickname } }));
}
export function unhideAccount(nickname: string) {
  return unwrap(
    api.DELETE("/api/v1/me/hidden-accounts/{nickname}", { params: { path: { nickname } } }),
  );
}
