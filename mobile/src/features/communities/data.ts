/**
 * The communities' phone logic (pure, tested in `__tests__/data.test.ts`). The website's own rules
 * and lists are synced, never copied: `./home/*` (frontend/src/features/home: the feed's tabs, the
 * composer's quick starts, "il y a 2 h") and `./post/*` (frontend/src/features/post: report reasons,
 * comment tags, "moi aussi", "Traduire"). Here only what the phone adds around them: merging pages,
 * the comment tree after a reply, the composer's checks, the side parts' numbers.
 */
import { postHref } from "@/lib/routes";

import type {
  Comment,
  CommunityTab,
  ForYou,
  Media,
  MyCommunity,
  Post,
  PostCard,
  TextCheck,
} from "./api";
import { COMMUNITY_TABS } from "./home/data";

/* ---------------------------------------------------------------- feed */

/** The feed's tabs a reader gets: "Pour vous" and "Suivis" need an account (website CommunityView). */
export function tabsFor(signedIn: boolean): CommunityTab[] {
  return COMMUNITY_TABS.filter((k) => signedIn || (k !== "for_you" && k !== "following"));
}

/** The tab shown: the reader's pick when it is offered, else "Pour vous" signed in, "Récents" otherwise. */
export function effectiveTab(chosen: CommunityTab | null, signedIn: boolean): CommunityTab {
  const offered = tabsFor(signedIn);
  if (chosen && offered.includes(chosen)) return chosen;
  return signedIn ? "for_you" : "latest";
}

/** The next page after the ones shown, without a post twice (a new post may shift the pages). */
export function mergePosts(shown: readonly PostCard[], more: readonly PostCard[]): PostCard[] {
  const seen = new Set(shown.map((p) => p.id));
  return [...shown, ...more.filter((p) => !seen.has(p.id))];
}

/** A post just published goes on top of the feed (once). */
export function prependPost(shown: readonly PostCard[], post: PostCard): PostCard[] {
  return [post, ...shown.filter((p) => p.id !== post.id)];
}

/** A count after the reader toggled her own mark (the website's optimistic "Utile · n"). */
export function countWith(base: number, wasOn: boolean, isOn: boolean): number {
  return Math.max(0, base + (isOn ? 1 : 0) - (wasOn ? 1 : 0));
}

/** The chip at the end of a feed card's head (website home PostCard). */
export function cardBadge(
  post: Pick<PostCard, "has_accepted_answer" | "kind" | "counts">,
): "accepted" | "unanswered" | null {
  if (post.has_accepted_answer) return "accepted";
  if (post.kind === "question" && post.counts.comments === 0) return "unanswered";
  return null;
}

/** The animateur hides a post with one of these reasons (website home PostCard). */
export const ANIMATEUR_HIDE_REASONS = ["personal_info", "accusation", "spam"] as const;

/** The comments' order on the post page: "Les plus utiles", "Les plus récentes". */
export const SORTS = ["best", "new"] as const;

/* ---------------------------------------------------------------- the post page */

/** The badge in the post's band (website PostHead). */
export function postBadge(
  post: Pick<Post, "kind" | "has_accepted_answer" | "author"> & { shared_dispute?: unknown },
): "shared" | "accepted" | "waiting" | "store" | null {
  if (post.shared_dispute) return "shared";
  if (post.kind === "question") return post.has_accepted_answer ? "accepted" : "waiting";
  return post.author.kind === "store" ? "store" : null;
}

/** "Ce qui compte" for a discussion, "Une bonne réponse" for a question (website PostScreen aside). */
export const COUNT_LINES = [
  { key: "told", ok: false },
  { key: "notCounted", ok: false },
  { key: "counted", ok: true },
] as const;
export const GOOD_LINES = [
  { key: "lived", ok: true },
  { key: "accepted", ok: true },
  { key: "noLabel", ok: false },
] as const;
/** "Les règles, en 4 lignes". */
export const RULES = ["facts", "noNames", "order", "level"] as const;

/** The pinned answers shown inside the post, and the rest under it. */
export function splitPinned(comments: readonly Comment[]): { pinned: Comment[]; rest: Comment[] } {
  const top = (c: Comment) => c.pinned && !c.parent_id;
  return { pinned: comments.filter(top), rest: comments.filter((c) => !top(c)) };
}

/** A reply lands under its parent, wherever the parent is in the tree; a new answer goes on top. */
export function addReply(comments: readonly Comment[], reply: Comment): Comment[] {
  if (!reply.parent_id) return [reply, ...comments];
  const walk = (list: readonly Comment[]): Comment[] =>
    list.map((x) =>
      x.id === reply.parent_id
        ? { ...x, replies: [...(x.replies ?? []), reply] }
        : { ...x, replies: walk(x.replies ?? []) },
    );
  return walk(comments);
}

/** One comment replaced in the tree (pinned, hidden, its replies loaded). */
export function replaceComment(comments: readonly Comment[], next: Comment): Comment[] {
  return comments.map((x) =>
    x.id === next.id ? next : { ...x, replies: replaceComment(x.replies ?? [], next) },
  );
}

/** After "Accepter cette réponse": only that answer wears the tag. */
export function markAccepted(comments: readonly Comment[], acceptedId: string | null): Comment[] {
  return comments.map((c) => ({ ...c, is_accepted: c.id === acceptedId }));
}

/** Every name that wrote in the loaded tree (for "n personnes"). */
export function namesOf(comments: readonly Comment[]): string[] {
  return comments.flatMap((c) => [c.author?.display_name ?? "", ...namesOf(c.replies ?? [])]);
}

/* ---------------------------------------------------------------- the composer */

/** A post's title needs this many characters (website composer: "il manque : un titre"). */
export const TITLE_MIN = 8;
/** A reply's longest text (website post Composer). */
export const BODY_MAX = 2000;
/** Pictures in one post or reply (website: the first four files of a pick). */
export const MAX_PICTURES = 4;

/** Pictures where the automatic check sees a number or a face, not masked yet. */
export function toMask(pictures: readonly Media[]): Media[] {
  return pictures.filter(
    (p) =>
      !!p.check &&
      p.check.state !== "masked" &&
      (p.check.phones?.length ?? 0) + (p.check.faces?.length ?? 0) > 0,
  );
}

/** The two refusals of the community's text check (backend filters: numbers, labels on people). */
export const BLOCKED_CODES = ["phone_number_not_allowed", "accusation_not_allowed"] as const;
export type BlockedCode = (typeof BLOCKED_CODES)[number];

export interface Blocked {
  code: BlockedCode;
  /** The text accuses someone: "file a claim" instead (a link to the claim window). */
  fileClaim: boolean;
}

/** What the live check (`POST /content-check`) or a refusal of the server says about a text. */
export function blockedOf(
  check: Pick<TextCheck, "allowed" | "blocked_code" | "suggest"> | null | undefined,
): Blocked | null {
  if (!check || check.allowed || !check.blocked_code) return null;
  const code = (BLOCKED_CODES as readonly string[]).includes(check.blocked_code)
    ? (check.blocked_code as BlockedCode)
    : "accusation_not_allowed";
  return { code, fileClaim: check.suggest === "file_claim" || code === "accusation_not_allowed" };
}

/** A refusal of `POST /posts` or `/comments`, read like the live check (`details.suggest`). */
export function blockedFromError(
  code: string,
  details: Readonly<Record<string, unknown>>,
): Blocked | null {
  if (code === "content_blocked") return { code: "accusation_not_allowed", fileClaim: true };
  if (!(BLOCKED_CODES as readonly string[]).includes(code)) return null;
  return blockedOf({
    allowed: false,
    blocked_code: code,
    suggest: (details.suggest as string) ?? null,
  });
}

export interface ComposerDraft {
  community: string;
  title: string;
  sharing: boolean;
  busy: boolean;
  uploading: boolean;
  blocked: Blocked | null;
  pictures: readonly Media[];
}

/** "il manque : un titre" (website composer). */
export function titleMissing(title: string): boolean {
  return title.trim().length < TITLE_MIN;
}

/** Whether "Poser la question" / "Publier" / "Partager" may go. */
export function canPublish(d: ComposerDraft): boolean {
  return (
    !!d.community &&
    !titleMissing(d.title) &&
    !d.busy &&
    !d.uploading &&
    !d.blocked &&
    toMask(d.pictures).length === 0
  );
}

/* ---------------------------------------------------------------- side parts */

export type ForYouRow =
  | {
      key: "answers" | "replies" | "accepted";
      fresh: boolean;
      n: number;
      post: { id: string; title: string } | null;
    }
  | { key: "unanswered"; fresh: false; n: number; slug: string | null };

/** "POUR VOUS ICI": what moved for the reader, only the lines with a number (website ForYou). */
export function forYouRows(data: ForYou): ForYouRow[] {
  const rows: ForYouRow[] = [
    {
      key: "answers",
      fresh: true,
      n: data.answers_to_my_posts.count,
      post: data.answers_to_my_posts.posts[0]?.post ?? null,
    },
    {
      key: "replies",
      fresh: true,
      n: data.replies_to_my_comments.count,
      post: data.replies_to_my_comments.posts[0]?.post ?? null,
    },
    {
      key: "accepted",
      fresh: false,
      n: data.accepted.count,
      post: data.accepted.items[0]?.post ?? null,
    },
    {
      key: "unanswered",
      fresh: false,
      n: data.new_in_my_communities.unanswered,
      slug:
        data.new_in_my_communities.communities.find((c) => c.unanswered > 0)?.community.slug ??
        null,
    },
  ];
  return rows.filter((r) => r.n > 0);
}

/** "VOS COMMUNAUTÉS": the week's posts as bars (24 px high at most, 3 at least) and their sum. */
export function pulseOf(pulse: MyCommunity["pulse"]): { bars: number[]; week: number } {
  const top = Math.max(1, ...pulse.map((d) => d.posts));
  return {
    bars: pulse.map((d) => Math.max(3, Math.round((d.posts / top) * 24))),
    week: pulse.reduce((sum, d) => sum + d.posts, 0),
  };
}

/** "SUJETS DE LA SEMAINE": the size says how much people talk about it (0 = the most). */
export function subjectLevel(posts: number, top: number): 0 | 1 | 2 {
  const max = Math.max(1, top);
  if (posts >= max * 0.75) return 0;
  if (posts >= max * 0.5) return 1;
  return 2;
}

/* ---------------------------------------------------------------- links and pictures */

/** A picture's address: the API sends absolute (presigned) or relative URLs. */
export function absoluteUrl(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** The post's address on the website (what "Partager" sends). */
export function postWebUrl(webOrigin: string, id: string): string {
  return `${webOrigin.replace(/\/+$/, "")}${postHref(id)}`;
}

/** "@amira" for a member (the website's `nameOf`), a store keeps its name. */
export function nameOf(author: { kind: string; display_name: string }): string {
  return author.kind === "user" && !author.display_name.startsWith("@")
    ? `@${author.display_name}`
    : author.display_name;
}

/** "Chic Store" -> "CS", "@amira" -> "A" (the website's `initials`). */
export function initials(name: string): string {
  const words = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 1)).toUpperCase();
}
