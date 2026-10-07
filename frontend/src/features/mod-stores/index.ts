/**
 * "Modération › Boutiques" (`/moderation/stores`): store ownership proofs, top tiers to confirm,
 * store page snapshots.
 *
 * Also the public entry of the moderator queue kit (label-free, like src/components/ui): the split
 * view, J / K keys, ages, ids with a copy button, the decision dialog with ready reasons, the
 * audited evidence original, an account card. Other moderator pages import it from here.
 */
export { ModStoresScreen } from "./components/ModStoresScreen";

export { DecisionDialog, type DecisionDialogProps, type ReasonSpec } from "./kit/DecisionDialog";
export { apiErrorText, isForbidden, type CodeWords } from "./kit/errors";
export {
  ROW_ATTR,
  useLoad,
  useNow,
  useQueueKeys,
  useUrlParams,
  type KeyAction,
  type Loaded,
} from "./kit/hooks";
export {
  ActionBar,
  CaseCard,
  CaseSkeleton,
  ListBody,
  ListHead,
  ListSkeleton,
  QueueRow,
  SplitView,
} from "./kit/layout";
export {
  AGE_CLASS,
  ageLevel,
  countBy,
  DAY_MS,
  HOUR_MS,
  matchesQuery,
  moveCursor,
  nextAfter,
  reasonValid,
  shortId,
  type AgeLevel,
  type AgeThresholds,
} from "./kit/logic";
export { OriginalImage, type OriginalWord } from "./kit/OriginalImage";
export {
  AgeTag,
  CopyId,
  ErrorLine,
  FilterChips,
  FullDate,
  Notice,
  SearchField,
  SectionHead,
  ShortcutHints,
} from "./kit/parts";
export { StaffUserCard, type StaffUserWord } from "./kit/StaffUserCard";
