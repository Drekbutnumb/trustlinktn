// SYNCED FROM frontend/src/features/profile/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The buyer profile's calls (build map ACC-1, ACC-2; contract `docs/contracts/section-8a-store-profile.md`):
 * the public profile (reached by its nickname only), its posts, reviews and communities; her own
 * profile and its edits; her record and who looked; a store's view inside a confirmed order. On
 * her own profile: her own posts and comments with what a moderator did to them, the nickname
 * change (the 30-day rule), replaying the home's tour. On another member's: hiding her posts.
 * Every list is a page: `next_cursor` comes back as `cursor` ("Voir plus").
 */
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
/** A buyer's profile (a store's nickname answers `{kind: "store", slug}` only: its page). */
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

/** "Qui a regardé": every store that looked, newest first, a page at a time. */
export function recordViews(signal?: AbortSignal, cursor?: string | null) {
  return unwrap(api.GET("/api/v1/me/record/views", { params: { query: paged(cursor) }, signal }));
}
export type RecordView = Awaited<ReturnType<typeof recordViews>>["items"][number];

/* ---- her own lists (her own profile only) ---- */

/** "Mes publications": hers, with their status when a moderator hid or removed one. */
export function myPosts(signal?: AbortSignal, cursor?: string | null) {
  return unwrap(api.GET("/api/v1/me/posts", { params: { query: paged(cursor) }, signal }));
}
/** "Mes commentaires": hers, each with its post. */
export function myComments(signal?: AbortSignal, cursor?: string | null) {
  return unwrap(api.GET("/api/v1/me/comments", { params: { query: paged(cursor) }, signal }));
}
/** Why a moderator hid or removed her post (the post page gives its author the reason). */
export async function postReason(postId: string, signal?: AbortSignal): Promise<string | null> {
  const post = await unwrap(
    api.GET("/api/v1/posts/{post_id}", { params: { path: { post_id: postId } }, signal }),
  );
  return post.removal_reason ?? null;
}

/** "Relancer la visite": the tour counts as not seen, so the home shows it again. */
export function replayTour(key: string) {
  return unwrap(api.DELETE("/api/v1/me/tours/{key}", { params: { path: { key } } }));
}

/* ---- the nickname (the settings' change, from the profile editor) ---- */

/** Her account settings: the nickname and when it may change again (`nickname_change_after`). */
export function mySettings(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/settings", { signal }));
}
export function saveNickname(nickname: string) {
  return unwrap(api.PATCH("/api/v1/me/settings", { body: { nickname } }));
}
export { nicknameAvailable };

/* ---- another member ---- */

/** "Ne plus voir ses publications": changes only what she reads (Paramètres › Confidentialité). */
export function hideAccount(nickname: string) {
  return unwrap(api.POST("/api/v1/me/hidden-accounts", { body: { nickname } }));
}
export function unhideAccount(nickname: string) {
  return unwrap(
    api.DELETE("/api/v1/me/hidden-accounts/{nickname}", { params: { path: { nickname } } }),
  );
}
