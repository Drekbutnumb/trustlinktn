import { postHref } from "@/lib/routes";

import type {
  Comment,
  Community,
  CommunityTab,
  FeedReason,
  ForYou,
  Media,
  Mention,
  MyCommunity,
  Post,
  PostCard,
  PostTarget,
} from "./api";
import {
  COMMUNITY_TABS,
  COMPOSE_MODES,
  FEED_REASONS,
  type ComposeMode,
  type FeedReasonCode,
} from "./home/data";
import { citableNames, isBlocked, type LimitState } from "./post/rules";

export function tabsFor(signedIn: boolean): CommunityTab[] {
  return COMMUNITY_TABS.filter((k) => signedIn || (k !== "for_you" && k !== "following"));
}

export function effectiveTab(chosen: CommunityTab | null, signedIn: boolean): CommunityTab {
  const offered = tabsFor(signedIn);
  if (chosen && offered.includes(chosen)) return chosen;
  return signedIn ? "for_you" : "latest";
}

export function emptyKey(tab: CommunityTab): "empty" | "emptyShared" {
  return tab === "shared" ? "emptyShared" : "empty";
}

export function mergePosts(shown: readonly PostCard[], more: readonly PostCard[]): PostCard[] {
  const seen = new Set(shown.map((p) => p.id));
  return [...shown, ...more.filter((p) => !seen.has(p.id))];
}

export function prependPost(shown: readonly PostCard[], post: PostCard): PostCard[] {
  return [post, ...shown.filter((p) => p.id !== post.id)];
}

export function countWith(base: number, wasOn: boolean, isOn: boolean): number {
  return Math.max(0, base + (isOn ? 1 : 0) - (wasOn ? 1 : 0));
}

export function cardBadge(
  post: Pick<PostCard, "has_accepted_answer" | "kind" | "counts"> & { shared_dispute?: unknown },
): "accepted" | "unanswered" | "shared" | null {
  if (post.has_accepted_answer) return "accepted";
  if (post.kind === "question" && post.counts.comments === 0) return "unanswered";
  if (post.shared_dispute) return "shared";
  return null;
}

export const ANIMATEUR_HIDE_REASONS = ["personal_info", "accusation", "spam"] as const;

export const RESTORE_GONE = ["not_hidden_by_you", "not_visible", "not_animateur", "conflict"];

export const SORTS = ["best", "new"] as const;

export type ReasonWords =
  | { code: FeedReasonCode; values: { community: string; store: string | null } }
  | { code: null; message: string };

export function reasonWords(r: FeedReason, community: string): ReasonWords {
  const p = (r.params ?? {}) as Record<string, unknown>;
  const code = FEED_REASONS.find((c) => c === r.code);
  if (!code) return { code: null, message: r.message };
  const handle = typeof p.handle === "string" && p.handle ? `@${p.handle.replace(/^@/, "")}` : null;
  return {
    code,
    values: {
      community: typeof p.community === "string" && p.community ? p.community : community,
      store: handle,
    },
  };
}

export function postBadge(
  post: Pick<Post, "kind" | "has_accepted_answer" | "author"> & { shared_dispute?: unknown },
): "shared" | "accepted" | "waiting" | "store" | null {
  if (post.shared_dispute) return "shared";
  if (post.kind === "question") return post.has_accepted_answer ? "accepted" : "waiting";
  return post.author.kind === "store" ? "store" : null;
}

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
export const RULES = ["facts", "noNames", "order", "level"] as const;

export function splitPinned(comments: readonly Comment[]): { pinned: Comment[]; rest: Comment[] } {
  const top = (c: Comment) => c.pinned && !c.parent_id;
  return { pinned: comments.filter(top), rest: comments.filter((c) => !top(c)) };
}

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

export function replaceComment(comments: readonly Comment[], next: Comment): Comment[] {
  return comments.map((x) =>
    x.id === next.id ? next : { ...x, replies: replaceComment(x.replies ?? [], next) },
  );
}

export function markAccepted(comments: readonly Comment[], acceptedId: string | null): Comment[] {
  return comments.map((c) => ({ ...c, is_accepted: c.id === acceptedId }));
}

export function namesOf(comments: readonly Comment[]): string[] {
  return comments.flatMap((c) => [c.author?.display_name ?? "", ...namesOf(c.replies ?? [])]);
}

export function citableOf(
  post: Pick<Post, "author"> & { shared_dispute?: Post["shared_dispute"] },
  animateurs: readonly string[],
  me: string,
): string[] {
  const respondent = post.shared_dispute?.card?.respondent;
  return citableNames(
    [
      post.author.kind === "user"
        ? post.author.display_name
        : post.author.store?.verified
          ? post.author.store.handle
          : null,
      ...animateurs,
      respondent?.kind === "store" && respondent.owner_verified ? respondent.handle : null,
    ],
    me,
  );
}

export function editChanges(
  post: Pick<Post, "title" | "body" | "kind"> & { price?: string | null },
  next: { title: string; body: string; price: string },
): { title?: string; body?: string; price?: string | null } {
  const price = post.price ?? "";
  return {
    ...(next.title !== post.title ? { title: next.title.trim() } : {}),
    ...(next.body !== post.body ? { body: next.body.trim() } : {}),
    ...(post.kind === "store_post" && next.price !== price
      ? { price: next.price.trim() ? next.price.trim().replace(",", ".") : null }
      : {}),
  };
}

export const TITLE_MIN = 8;
export const BODY_MAX = 2000;
export const MAX_PICTURES = 4;
export const FILE_FALLBACK = { pictures: 4, files: 0, fileMimes: [] as string[], fileMaxMb: 5 };

export function toMask(pictures: readonly Media[]): Media[] {
  return pictures.filter(
    (p) =>
      !!p.check &&
      p.check.state !== "masked" &&
      (p.check.phones?.length ?? 0) + (p.check.faces?.length ?? 0) > 0,
  );
}

export function isFile(media: { mime: string }): boolean {
  return !media.mime.startsWith("image/");
}

export function pictureRoom(max: number, attached: readonly { mime: string }[]): number {
  return Math.max(0, max - attached.filter((m) => !isFile(m)).length);
}

export function modesFor(canStore: boolean): (typeof COMPOSE_MODES)[number][] {
  return COMPOSE_MODES.filter((m) => !m.storeOnly || canStore);
}

export function linkMode(link: {
  compose?: string | null;
  shareDispute?: string | null;
}): ComposeMode {
  if (link.compose === "store") return "store";
  if (link.shareDispute) return "dispute";
  return "question";
}

export function effectiveMode(picked: ComposeMode, canStore: boolean): ComposeMode {
  return picked === "store" && !canStore ? "question" : picked;
}

export function kindOf(mode: ComposeMode): string {
  return COMPOSE_MODES.find((m) => m.key === mode)?.kind ?? "question";
}

export function communityOptions(
  mode: ComposeMode,
  targets: readonly PostTarget[],
  communities: readonly Pick<Community, "slug" | "name" | "archived">[],
): { slug: string; name: string }[] {
  if (mode === "store" && targets.length > 0) {
    return targets.map((x) => ({ slug: x.community.slug, name: x.community.name }));
  }
  return communities.filter((c) => !c.archived).map((c) => ({ slug: c.slug, name: c.name }));
}

export function chosenCommunity(
  picked: string,
  mode: ComposeMode,
  targets: readonly PostTarget[],
  options: readonly { slug: string }[],
): string {
  const offered =
    mode === "store" && targets.length > 0
      ? new Set(targets.map((x) => x.community.slug))
      : new Set(options.map((o) => o.slug));
  return picked && offered.has(picked) ? picked : (options[0]?.slug ?? "");
}

export interface SendGate {
  missing: string | null;
  busy: boolean;
  uploading: boolean;
  refused: boolean;
  notHers: boolean;
  limit: LimitState | null;
  toMask: number;
}

export function sendOff(g: SendGate): boolean {
  return (
    Boolean(g.missing) ||
    g.busy ||
    g.uploading ||
    g.refused ||
    g.notHers ||
    isBlocked(g.limit) ||
    g.toMask > 0
  );
}

export function citeAt(
  body: string,
  at: number,
  name: string | null,
  max: number = BODY_MAX,
): { text: string; cursor: number } {
  const pos = Math.max(0, Math.min(at, body.length));
  const before = body.slice(0, pos);
  const word = name ? `@${name} ` : "@";
  const glue = before && !/\s$/.test(before) ? " " : "";
  const text = `${before}${glue}${word}${body.slice(pos)}`.slice(0, max);
  return { text, cursor: Math.min(text.length, before.length + glue.length + word.length) };
}

export const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;

export function clipboardFile(
  data: string,
  at: number,
): { uri: string; fileName: string; mimeType: string } | null {
  const m = /^data:(image\/[a-z]+);base64,/i.exec(data);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  const mime = raw === "image/jpg" ? "image/jpeg" : raw;
  if (!(IMAGE_MIMES as readonly string[]).includes(mime)) return null;
  const ext = mime === "image/jpeg" ? "jpg" : mime.slice("image/".length);
  return { uri: data, fileName: `capture-${at}.${ext}`, mimeType: mime };
}

export function newDraftId(random?: () => number): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (!random && typeof c?.randomUUID === "function") return c.randomUUID();
  const next = random ?? Math.random;
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = Math.floor(next() * 16);
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function mentionLook(
  m: Pick<Mention, "handle" | "url" | "verified" | "verification_kind">,
): {
  name: string;
  tag: "verified" | "verifiedHere" | "unverified";
} {
  return {
    name: m.handle ? `@${m.handle.replace(/^@/, "")}` : m.url,
    tag: !m.verified
      ? "unverified"
      : m.verification_kind === "native"
        ? "verifiedHere"
        : "verified",
  };
}

export type ForYouRow =
  | {
      key: "answers" | "replies" | "accepted";
      fresh: boolean;
      n: number;
      post: { id: string; title: string } | null;
    }
  | { key: "unanswered"; fresh: false; n: number; slug: string | null };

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

export function pulseOf(pulse: MyCommunity["pulse"]): { bars: number[]; week: number } {
  const top = Math.max(1, ...pulse.map((d) => d.posts));
  return {
    bars: pulse.map((d) => Math.max(3, Math.round((d.posts / top) * 24))),
    week: pulse.reduce((sum, d) => sum + d.posts, 0),
  };
}

export function subjectLevel(posts: number, top: number): 0 | 1 | 2 {
  const max = Math.max(1, top);
  if (posts >= max * 0.75) return 0;
  if (posts >= max * 0.5) return 1;
  return 2;
}

export function absoluteUrl(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}${url.startsWith("/") ? "" : "/"}${url}`;
}

export function postWebUrl(webOrigin: string, id: string): string {
  return `${webOrigin.replace(/\/+$/, "")}${postHref(id)}`;
}

export function nameOf(author: { kind: string; display_name: string }): string {
  return author.kind === "user" && !author.display_name.startsWith("@")
    ? `@${author.display_name}`
    : author.display_name;
}

export function initials(name: string): string {
  const words = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 1)).toUpperCase();
}
