/**
 * The communities' calls: the website's own (synced, `./home/api.ts` for the feed and its side
 * parts, `./post/api.ts` for the post page), plus what the phone's composer adds: pictures in a post
 * (`media_ids`, which `POST /posts` takes) and the live text check (`POST /content-check`, the same
 * check the website's Messages runs while typing).
 */
import { api, unwrap, type components } from "@/lib/api";

import type { PostCard } from "./home/api";

export {
  getCommunities,
  getCommunityFeed,
  getCommunityWeek,
  getForYou,
  getHiddenPosts,
  getMyCommunities,
  getSharedPreview,
  getSubjects,
  getSuggestedCommunities,
  hidePostAsAnimateur,
  pinPost,
  proposeCommunity,
  reactToPost,
  recordSharedViews,
  visitCommunity,
  type Community,
  type CommunityTab,
  type CommunityWeek,
  type ForYou,
  type HiddenPost,
  type MyCommunity,
  type PostCard,
  type Subject,
} from "./home/api";
export {
  acceptAnswer,
  addComment,
  followCommunity,
  followPost,
  getComment,
  getComments,
  getCommunity,
  getPost,
  getRelated,
  hideComment,
  maskPicture,
  pinComment,
  reactComment,
  reactPost,
  report,
  translate,
  uploadPicture,
  type Comment,
  type DisputeCard,
  type Media,
  type Post,
  type Sort,
} from "./post/api";

export type TextCheck = components["schemas"]["TextCheckOut"];
export type SharedProductShape = components["schemas"]["SharedProductOut"];
export type ProductCard = components["schemas"]["MarketCardOut"];

/** A new post (website composer), with the pictures the phone adds (`media_ids`). */
export function publishPost(body: {
  community: string;
  kind: string;
  title: string;
  body: string;
  media_ids?: string[];
  product_id?: string;
  product_card?: "big" | "mini";
}): Promise<PostCard> {
  return unwrap(api.POST("/api/v1/posts", { body }));
}

/** Label words and numbers in a draft: a hint while typing, the server decides on publishing. */
export function checkText(text: string, signal?: AbortSignal): Promise<TextCheck> {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}
