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

export async function followCommunity(slug: string, on: boolean): Promise<void> {
  const params = { path: { slug } };
  await unwrap(
    on
      ? api.PUT("/api/v1/communities/{slug}/follow", { params })
      : api.DELETE("/api/v1/communities/{slug}/follow", { params }),
  );
}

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

export async function translate(text: string, target: string): Promise<string | null> {
  const out = await unwrap(
    api.POST("/api/v1/ai/translate", { body: { text, target: target as "fr" | "ar" | "en" } }),
  );
  return out.translated;
}

export const uploadPicture = uploadMedia;

export function maskPicture(id: string): Promise<Media> {
  return unwrap(api.POST("/api/v1/media/{media_id}/mask", { params: { path: { media_id: id } } }));
}

export function editPost(
  id: string,
  body: { title?: string; body?: string; price?: string | null },
): Promise<Post> {
  return unwrap(api.PATCH("/api/v1/posts/{post_id}", { params: { path: { post_id: id } }, body }));
}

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

export async function undoHideComment(id: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/comments/{comment_id}/animateur-hide", {
      params: { path: { comment_id: id } },
    }),
  );
}

export async function undoHidePost(id: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/posts/{post_id}/animateur-hide", { params: { path: { post_id: id } } }),
  );
}

export type TextCheck = Schemas["TextCheckOut"];
export type PostingLimits = Schemas["PostingLimitsOut"];
export type CommunityReference = Schemas["CommunityReferenceOut"];
export type Mention = Schemas["MentionOut"];
export type MemberMention = Schemas["MemberMentionOut"];
export type Author = Schemas["AuthorOut"];

export function checkText(text: string, signal?: AbortSignal): Promise<TextCheck> {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}

export function getPostingLimits(signal?: AbortSignal): Promise<PostingLimits> {
  return unwrap(api.GET("/api/v1/me/posting-limits", { signal }));
}

let reference: Promise<CommunityReference | null> | null = null;

export function getCommunityReference(): Promise<CommunityReference | null> {
  reference ??= unwrap(api.GET("/api/v1/community/reference")).catch(() => {
    reference = null;
    return null;
  });
  return reference;
}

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
