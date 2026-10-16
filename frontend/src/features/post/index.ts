/** One community post (docs/design/post-desktop.dc.html, build map COM-3 / COM-6). */
export { PostScreen } from "./components/PostScreen";
/**
 * What the home's communities view shows the same way as the post page: the live rule check, the
 * posting limits, store mentions, author links, the "modifié" mark, a shared dispute's card, and
 * the composers' helpers (the post feature owns the communities' rules).
 */
export {
  AuthorName,
  EditedMark,
  LimitsLine,
  StoreMentions,
  TextCheckLine,
} from "./components/community-parts";
export { FileChip, isFile, Picture, RemoveButton } from "./components/parts";
export { SharedDispute } from "./components/SharedDispute";
export { useCommunityReference, usePostingLimits, useReportReasons, useTextCheck } from "./hooks";
export { deletePost, maskPicture, report, undoHidePost, uploadPicture } from "./api";
export type { Media } from "./api";
export { isBlocked, limitState, type LimitState } from "./rules";
