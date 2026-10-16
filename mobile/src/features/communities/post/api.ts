// SYNCED FROM frontend/src/features/communities/../post/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The post page's calls (drawing post-desktop, build map COM-3 / COM-6): the post, its comments
 * (a tree, best or newest first), replying with pictures, reactions, following, the accepted answer,
 * the animateur's tools and reports. Reading is public; everything else needs an account.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";
import { uploadMedia } from "@/lib/api/uploads";

type Schemas = components["schemas"];

export type Post = Schemas["PostOut"];
export type Comment = Schemas["CommentOut"];
export type Community = Schemas["CommunityOut"];
export type PostCard = Schemas["PostCardOut"];
export type Media = Schemas["MediaOut"];
export type DisputeCard = Schemas["DisputeCardOut"];
export type Sort = "best" | "new";

export function getPost(id: string, signal?: AbortSignal): Promise<Post> {
  return unwrap(api.GET("/api/v1/posts/{post_id}", { params: { path: { post_id: id } }, signal }));
}

export function getComments(id: string, sort: Sort, cursor: string | null, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/posts/{post_id}/comments", {
      params: { path: { post_id: id }, query: { sort, cursor, limit: 20 } },
      signal,
    }),
  );
}

/** One comment with its replies ("Voir n réponses de plus"). */
export function getComment(id: string, sort: Sort): Promise<Comment> {
  return unwrap(
    api.GET("/api/v1/comments/{comment_id}", {
      params: { path: { comment_id: id }, query: { sort } },
    }),
  );
}

export function getCommunity(slug: string, signal?: AbortSignal): Promise<Community> {
  return unwrap(api.GET("/api/v1/communities/{slug}", { params: { path: { slug } }, signal }));
}

/** "Membre" / "Rejoindre" next to the community's name in the title row. */
export async function followCommunity(slug: string, on: boolean): Promise<void> {
  const params = { path: { slug } };
  await unwrap(
    on
      ? api.PUT("/api/v1/communities/{slug}/follow", { params })
      : api.DELETE("/api/v1/communities/{slug}/follow", { params }),
  );
}

/** "Dans la même communauté": its latest posts. */
export async function getRelated(slug: string, signal?: AbortSignal): Promise<PostCard[]> {
  const page = await unwrap(
    api.GET("/api/v1/feed", { params: { query: { tab: "latest", community: slug } }, signal }),
  );
  return page.items;
}

export function addComment(
  postId: string,
  body: { body: string; parent_id?: string | null; media_ids?: string[] },
): Promise<Comment> {
  return unwrap(
    api.POST("/api/v1/posts/{post_id}/comments", {
      params: { path: { post_id: postId } },
      body: { body: body.body, parent_id: body.parent_id ?? null, media_ids: body.media_ids ?? [] },
    }),
  );
}

export function reactPost(postId: string, kind: "upvote" | "save" | "share", on: boolean) {
  const params = { path: { post_id: postId, kind } };
  return unwrap(
    on
      ? api.PUT("/api/v1/posts/{post_id}/reactions/{kind}", { params })
      : api.DELETE("/api/v1/posts/{post_id}/reactions/{kind}", { params }),
  );
}

export async function reactComment(commentId: string, on: boolean): Promise<void> {
  const params = { path: { comment_id: commentId, kind: "upvote" } };
  await unwrap(
    on
      ? api.PUT("/api/v1/comments/{comment_id}/reactions/{kind}", { params })
      : api.DELETE("/api/v1/comments/{comment_id}/reactions/{kind}", { params }),
  );
}

export function followPost(postId: string, on: boolean) {
  const params = { path: { post_id: postId } };
  return unwrap(
    on
      ? api.PUT("/api/v1/posts/{post_id}/follow", { params })
      : api.DELETE("/api/v1/posts/{post_id}/follow", { params }),
  );
}

export function acceptAnswer(postId: string, commentId: string | null): Promise<Post> {
  const params = { path: { post_id: postId } };
  return unwrap(
    commentId
      ? api.PUT("/api/v1/posts/{post_id}/accepted-answer", {
          params,
          body: { comment_id: commentId },
        })
      : api.DELETE("/api/v1/posts/{post_id}/accepted-answer", { params }),
  );
}

export async function pinComment(commentId: string, on: boolean): Promise<void> {
  const params = { path: { comment_id: commentId } };
  await unwrap(
    on
      ? api.POST("/api/v1/comments/{comment_id}/pin", { params })
      : api.DELETE("/api/v1/comments/{comment_id}/pin", { params }),
  );
}

/** The animateur hides a comment until a moderator decides (a reason code, never free blame). */
export async function hideComment(commentId: string, reason: string): Promise<void> {
  await unwrap(
    api.POST("/api/v1/comments/{comment_id}/animateur-hide", {
      params: { path: { comment_id: commentId } },
      body: { reason_code: reason, note: null },
    }),
  );
}

export async function report(
  targetType: "post" | "comment",
  targetId: string,
  reason: string,
): Promise<void> {
  await unwrap(
    api.POST("/api/v1/content-reports", {
      body: { target_type: targetType, target_id: targetId, reason, note: null },
    }),
  );
}

/** Null when no AI provider is reachable right now (said, not an error). */
export async function translate(text: string, target: string): Promise<string | null> {
  const out = await unwrap(
    api.POST("/api/v1/ai/translate", { body: { text, target: target as "fr" | "ar" | "en" } }),
  );
  return out.translated;
}

/** A picture for a reply (the shared upload: ticket, bytes, complete). */
export const uploadPicture = uploadMedia;

/** Masks the zones the automatic check proposed (a visible number, a face) before posting. */
export function maskPicture(id: string): Promise<Media> {
  return unwrap(api.POST("/api/v1/media/{media_id}/mask", { params: { path: { media_id: id } } }));
}

// ---------- the author's own post and replies (COM-6) ----------

/** The author edits the title, the text or (a store post) the price; `price: null` clears it. */
export function editPost(
  id: string,
  body: { title?: string; body?: string; price?: string | null },
): Promise<Post> {
  return unwrap(api.PATCH("/api/v1/posts/{post_id}", { params: { path: { post_id: id } }, body }));
}

/** The author deletes her post (kept as removed, history over overwrite). */
export async function deletePost(id: string): Promise<void> {
  await unwrap(api.DELETE("/api/v1/posts/{post_id}", { params: { path: { post_id: id } } }));
}

export function editComment(id: string, body: string): Promise<Comment> {
  return unwrap(
    api.PATCH("/api/v1/comments/{comment_id}", {
      params: { path: { comment_id: id } },
      body: { body },
    }),
  );
}

export async function deleteComment(id: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/comments/{comment_id}", { params: { path: { comment_id: id } } }),
  );
}

/** The animateur takes her own hide of a reply back, while no moderator has decided. */
export async function undoHideComment(id: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/comments/{comment_id}/animateur-hide", {
      params: { path: { comment_id: id } },
    }),
  );
}

/** The animateur takes her own hide of a post back, while no moderator has decided. */
export async function undoHidePost(id: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/posts/{post_id}/animateur-hide", { params: { path: { post_id: id } } }),
  );
}

// ---------- what every composer of the communities needs ----------

export type TextCheck = Schemas["TextCheckOut"];
export type PostingLimits = Schemas["PostingLimitsOut"];
export type CommunityReference = Schemas["CommunityReferenceOut"];
export type Mention = Schemas["MentionOut"];
export type MemberMention = Schemas["MemberMentionOut"];
export type Author = Schemas["AuthorOut"];

/** The live rule check while typing (same rules as publishing; always 200, verdict in `allowed`). */
export function checkText(text: string, signal?: AbortSignal): Promise<TextCheck> {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}

/** Can I post / reply now, what is left today, until when a posting pause lasts. */
export function getPostingLimits(signal?: AbortSignal): Promise<PostingLimits> {
  return unwrap(api.GET("/api/v1/me/posting-limits", { signal }));
}

let reference: Promise<CommunityReference | null> | null = null;

/**
 * Post kinds, report reasons and limits (lookup tables and settings, never hard-coded). Read once
 * per page load; null when the communities module is off (404) or the call failed.
 */
export function getCommunityReference(): Promise<CommunityReference | null> {
  reference ??= unwrap(api.GET("/api/v1/community/reference")).catch(() => {
    reference = null;
    return null;
  });
  return reference;
}

/** The short name of a store's page, or null (not verified, not open, no page). */
export async function storeSlugOf(profileId: string): Promise<string | null> {
  try {
    const out = await unwrap(
      api.GET("/api/v1/public/stores/by-profile/{profile_id}", {
        params: { path: { profile_id: profileId } },
      }),
    );
    return out.slug;
  } catch {
    return null;
  }
}

/**
 * "Déposez une réclamation avec ce texte": the words become a private claim draft on her account
 * (stored encrypted, never in a URL); the claim window opens it with `?draft=`.
 */
export async function claimDraftFrom(title: string, text: string): Promise<string> {
  const id = crypto.randomUUID();
  await unwrap(
    api.PUT("/api/v1/me/claim-drafts/{draft_id}", {
      params: { path: { draft_id: id } },
      body: { data: { about: "store", title, text }, evidence_ids: [] },
    }),
  );
  return id;
}
