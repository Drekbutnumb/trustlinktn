/**
 * The communities' calls: the website's own (synced, `./home/api.ts` for the feed, the composer and
 * the side parts, `./post/api.ts` for the post page and the composers' shared helpers), plus the one
 * call the phone makes its own way: the private claim draft of "déposez une réclamation avec ce
 * texte" (the website's id comes from `crypto.randomUUID()`, which not every phone runtime has).
 */
import { api, unwrap, type components } from "@/lib/api";

import { newDraftId } from "./data";

export {
  createPost,
  draftCaption,
  explainPost,
  getCommunities,
  getCommunityFeed,
  getCommunityWeek,
  getComposerHints,
  getForYou,
  getHiddenPosts,
  getMyCommunities,
  getMyDisputes,
  getMyProposals,
  getMyStore,
  getPostTargets,
  getSharedPreview,
  getSubjects,
  getSuggestedCommunities,
  hidePostAsAnimateur,
  pinPost,
  proposeCommunity,
  reactToPost,
  recordSharedViews,
  setPostNotInterested,
  visitCommunity,
  type Community,
  type CommunityTab,
  type CommunityWeek,
  type ComposerHints,
  type FeedReason,
  type ForYou,
  type HiddenPost,
  type MyClaim,
  type MyCommunity,
  type PostCard,
  type PostTarget,
  type Proposal,
  type Subject,
} from "./home/api";
export {
  acceptAnswer,
  addComment,
  checkText,
  deleteComment,
  deletePost,
  editComment,
  editPost,
  followCommunity,
  followPost,
  getComment,
  getComments,
  getCommunity,
  getCommunityReference,
  getPost,
  getPostingLimits,
  getRelated,
  hideComment,
  maskPicture,
  pinComment,
  reactComment,
  reactPost,
  report,
  storeSlugOf,
  translate,
  undoHideComment,
  undoHidePost,
  uploadPicture,
  type Author,
  type Comment,
  type CommunityReference,
  type DisputeCard,
  type Media,
  type MemberMention,
  type Mention,
  type Post,
  type PostingLimits,
  type Sort,
  type TextCheck,
} from "./post/api";

export type SharedProductShape = components["schemas"]["SharedProductOut"];
export type ProductCard = components["schemas"]["MarketCardOut"];

/**
 * "Déposez une réclamation avec ce texte": the words become a private claim draft on her account
 * (stored encrypted, never in a link); the claim screen opens it with `?draft=` (website
 * `claimDraftFrom`, the same call).
 */
export async function claimDraftFrom(title: string, text: string): Promise<string> {
  const id = newDraftId();
  await unwrap(
    api.PUT("/api/v1/me/claim-drafts/{draft_id}", {
      params: { path: { draft_id: id } },
      body: { data: { about: "store", title, text }, evidence_ids: [] },
    }),
  );
  return id;
}
