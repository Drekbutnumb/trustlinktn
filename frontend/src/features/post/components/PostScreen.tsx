"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { SharedProduct } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { useMe } from "@/lib/api/hooks";
import { useAuth } from "@/lib/auth";
import { toSegments, type Segment } from "@/lib/masked-text";
import { disputeHref, postHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  acceptAnswer,
  followPost,
  getComments,
  getCommunity,
  getPost,
  getRelated,
  reactPost,
  type Comment,
  type Community,
  type DisputeCard,
  type Post,
  type PostCard,
  type Sort,
} from "../api";
import { peopleOf } from "../rules";
import { CommentItem } from "./CommentItem";
import { Composer } from "./Composer";
import { Chip, initials, nameOf, Picture, useAgo } from "./parts";

const SORTS: readonly Sort[] = ["best", "new"];
const COUNTS = ["told", "notCounted", "counted"] as const;
const GOOD = ["lived", "accepted", "noLabel"] as const;
const RULES = ["facts", "noNames", "order", "level"] as const;

/** One community post (drawing post-desktop): the post, its comments, and what counts. */
export function PostScreen({ id }: { id: string }) {
  const t = useTranslations("post");
  const router = useRouter();
  const { me } = useMe();
  // Read once the session is known, so "Votre publication", "Utile" and following are the reader's.
  const auth = useAuth();
  const ready = !auth.isRestoring;
  const who = auth.isSignedIn;
  const [now] = useState(() => Date.now());
  const [post, setPost] = useState<Post | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [community, setCommunity] = useState<Community | null>(null);
  const [related, setRelated] = useState<PostCard[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("best");
  const [loaded, setLoaded] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    getPost(id, controller.signal).then(
      (p) => {
        setPost(p);
        getCommunity(p.community.slug, controller.signal).then(setCommunity, () => undefined);
        getRelated(p.community.slug, controller.signal).then(
          (items) => setRelated(items.filter((x) => x.id !== p.id).slice(0, 3)),
          () => undefined,
        );
      },
      (e: unknown) => {
        if (controller.signal.aborted) return;
        setFailed(e instanceof ApiError ? e.code : "error");
      },
    );
    return () => controller.abort();
  }, [id, ready, who]);

  const key = `${id}:${sort}:${who}`;
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    getComments(id, sort, null, controller.signal).then(
      (page) => {
        setComments(page.items);
        setCursor(page.next_cursor ?? null);
        setLoaded(key);
      },
      () => setLoaded(key),
    );
    return () => controller.abort();
  }, [id, sort, key, ready]);

  const more = async () => {
    if (!cursor) return;
    const page = await getComments(id, sort, cursor).catch(() => null);
    if (!page) return;
    setComments((prev) => [...prev, ...page.items]);
    setCursor(page.next_cursor ?? null);
  };

  const onPosted = useCallback((c: Comment) => {
    setComments((prev) => {
      if (!c.parent_id) return [c, ...prev];
      const add = (list: Comment[]): Comment[] =>
        list.map((x) =>
          x.id === c.parent_id
            ? { ...x, replies: [...(x.replies ?? []), c] }
            : { ...x, replies: add(x.replies ?? []) },
        );
      return add(prev);
    });
    setPost((p) => (p ? { ...p, counts: { ...p.counts, comments: p.counts.comments + 1 } } : p));
  }, []);

  if (failed) {
    return (
      <AppPage title={t("title")} narrow>
        <p className="text-muted" data-testid="post-missing">
          {failed === "post_not_found" ? t("missing") : t("failed")}
        </p>
      </AppPage>
    );
  }
  if (!post) return <AppPage title={t("title")} narrow />;

  const signedIn = me !== null;
  const animateurs = (community?.animateurs ?? []).map((a) => a.nickname.replace(/^@/, ""));
  const isAnimateur = community?.viewer.is_animateur ?? false;
  const pinned = comments.filter((c) => c.pinned && !c.parent_id);
  const rest = comments.filter((c) => !(c.pinned && !c.parent_id));
  const names = comments
    .flatMap((c) => [c, ...(c.replies ?? [])])
    .map((c) => c.author?.display_name ?? "");
  const ctx = {
    post,
    animateurs,
    isAnimateur,
    signedIn,
    now,
    sort,
    onPosted,
    onAccept: async (commentId: string | null) => {
      const next = await acceptAnswer(post.id, commentId).catch(() => null);
      if (next) {
        setPost(next);
        setComments((prev) =>
          prev.map((c) => ({ ...c, is_accepted: c.id === next.accepted_comment_id })),
        );
      }
    },
  };

  return (
    <AppPage
      title={t("title")}
      titleLead={
        <button
          type="button"
          onClick={() => router.back()}
          aria-label={t("back")}
          className="grid size-9 place-items-center rounded-full border border-line bg-transparent text-text"
        >
          <Icon name="arrowLeft" size={16} />
        </button>
      }
      titleExtra={
        <span className="text-[13px] text-muted">
          {t("in")} <strong className="text-text">#{post.community.name}</strong>
        </span>
      }
      aside={
        <Aside
          post={post}
          community={community}
          related={related}
          people={peopleOf(post.author.display_name, names)}
          signedIn={signedIn}
          now={now}
        />
      }
    >
      <article
        className="overflow-hidden rounded-xl border border-line bg-panel"
        data-testid="post"
        aria-label={post.title || t("title")}
      >
        <PostHead post={post} now={now} />
        <div className="px-5 pb-4 max-[640px]:px-3.5">
          {post.title ? (
            <h2 className="m-0 mt-1 font-display text-[24px] leading-[1.25]">{post.title}</h2>
          ) : null}
          {post.body ? (
            <p className="mt-2 mb-0 text-[15.5px] leading-[1.6] whitespace-pre-line">{post.body}</p>
          ) : null}
          {post.shared_product ? <SharedProduct shared={post.shared_product} /> : null}
          {post.price ? (
            <p className="mt-2 mb-0 font-mono text-[15px] font-bold">
              {post.price} {post.currency}
            </p>
          ) : null}
          {post.media.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {post.media.map((m) => (
                <Picture key={m.id} url={m.thumb_url ?? m.url} />
              ))}
            </div>
          ) : null}
          {post.shared_dispute ? <SharedDispute shared={post.shared_dispute} /> : null}
          {pinned.map((c) => (
            <div key={c.id} className="mt-3">
              <CommentItem comment={c} ctx={ctx} boxed />
            </div>
          ))}
        </div>
        <PostActions
          post={post}
          people={peopleOf(post.author.display_name, names)}
          signedIn={signedIn}
        />
        {me ? (
          <div className="border-t border-line2 px-5 py-3 max-[640px]:px-3.5">
            <Composer
              postId={post.id}
              me={`@${(me.nickname ?? me.display_name ?? "").replace(/^@/, "")}`}
              onPosted={onPosted}
            />
          </div>
        ) : (
          <p className="m-0 border-t border-line2 px-5 py-3 text-[13.5px] text-muted">
            <Link href={`${ROUTES.signIn}?next=${encodeURIComponent(postHref(post.id))}`}>
              {t("signInToReply")}
            </Link>
          </p>
        )}
      </article>

      <section className="mt-6" aria-labelledby="comments-title" data-testid="comments">
        <div className="mb-3 flex items-center gap-3">
          <h2 id="comments-title" className="m-0 font-display text-[18px]">
            {t("comments.title", { n: post.counts.comments })}
          </h2>
          <span className="flex-1" />
          <div role="group" aria-label={t("comments.sortAria")} className="flex gap-1.5">
            {SORTS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sort === s}
                onClick={() => setSort(s)}
                className={cn(
                  "h-8 rounded-full border px-3 text-[12.5px] font-bold",
                  sort === s
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-text",
                )}
              >
                {t(`comments.sort.${s}`)}
              </button>
            ))}
          </div>
        </div>
        {loaded !== key ? null : rest.length === 0 && pinned.length === 0 ? (
          <p className="text-muted" data-testid="comments-empty">
            {t("comments.empty")}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {rest.map((c) => (
              <li key={c.id}>
                <CommentItem comment={c} ctx={ctx} />
              </li>
            ))}
          </ul>
        )}
        {cursor ? (
          <div className="mt-3 flex justify-center">
            <Button variant="secondary" size="sm" onClick={() => void more()}>
              {t("comments.more")}
            </Button>
          </div>
        ) : null}
      </section>
    </AppPage>
  );
}

function PostHead({ post, now }: { post: Post; now: number }) {
  const t = useTranslations("post");
  const ago = useAgo();
  const badge = post.shared_dispute
    ? "shared"
    : post.kind === "question"
      ? post.has_accepted_answer
        ? "accepted"
        : "waiting"
      : post.author.kind === "store"
        ? "store"
        : null;
  const role = post.shared_dispute?.poster_role;
  return (
    <header className="px-5 pt-3.5 max-[640px]:px-3.5">
      <div className="flex items-center gap-2 border-b border-line2 pb-3 font-mono text-[11.5px] tracking-[0.08em] text-muted uppercase">
        <span>
          {t("kicker")} · #{post.community.name} · {ago(post.created_at, now)}
        </span>
        <span className="flex-1" />
        {badge ? (
          <span
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-xs border px-2 font-sans text-[11.5px] font-bold tracking-normal normal-case",
              badge === "accepted" ? "border-ok-line text-green" : "border-line text-text",
            )}
            data-testid="post-badge"
          >
            {t(`badge.${badge}`)}
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-3 py-3">
        <span
          aria-hidden
          className={cn(
            "grid size-10 place-items-center rounded-full font-display text-[14px] font-bold",
            post.author.kind === "store" ? "bg-panel2 text-text" : "bg-red text-white",
          )}
        >
          {initials(post.author.display_name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-[14.5px]">{nameOf(post.author)}</strong>
            {role === "reporter" ? <Chip tone="warn">{t("role.reporter")}</Chip> : null}
            {role === "store" ? <Chip tone="seller">{t("role.store")}</Chip> : null}
            {post.viewer.is_author ? <Chip tone="red">{t("yours")}</Chip> : null}
          </div>
          {post.shared_dispute || post.kind === "question" ? (
            <p className="m-0 text-[12.5px] text-muted">
              {post.shared_dispute ? t("sharedLine") : t("asks")}
            </p>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function Masked({ segments }: { segments: Segment[] }) {
  const t = useTranslations("post.mask");
  return (
    <>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          <span key={i}>{s.text}</span>
        ) : (
          <span
            key={i}
            role="img"
            aria-label={t(s.what)}
            title={t(s.what)}
            className="mx-0.5 inline-block h-[1em] w-16 rounded-xs bg-mask align-[-0.15em]"
          />
        ),
      )}
    </>
  );
}

/** The public dispute a post shares: its masked card, never the originals. */
function SharedDispute({ shared }: { shared: NonNullable<Post["shared_dispute"]> }) {
  const t = useTranslations("post.dispute");
  if (!shared.available || !shared.card)
    return (
      <p className="mt-3 mb-0 rounded-lg border border-dashed border-line px-4 py-3 text-[13.5px] text-muted">
        {t("unavailable")}
      </p>
    );
  const card: DisputeCard = shared.card;
  return (
    <Link
      href={disputeHref(card.case_number)}
      className="mt-3 block rounded-lg border border-line bg-bg px-4 py-3 text-text no-underline hover:border-line-hi"
      style={{ boxShadow: "inset 3px 0 0 var(--seller)" }}
      data-testid="shared-dispute"
    >
      <span className="flex flex-wrap items-center gap-2 text-[13px]">
        <strong>{card.respondent.name}</strong>
        <span className="font-mono text-[11.5px] text-muted">{card.case_number}</span>
        <span className="flex-1" />
        <Chip tone={card.public_state === "verified" ? "ok" : "plain"}>
          {t(`state.${card.public_state as "unverified" | "final_review" | "verified"}`)}
        </Chip>
      </span>
      <strong className="mt-1.5 block text-[15.5px]">
        <Masked segments={toSegments(card.title)} />
      </strong>
      <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
        <span>
          <span className="font-bold text-warn-text">{t("buyer")}</span>{" "}
          {t("side", { entries: card.claimant_side.entries, proofs: card.claimant_side.proofs })}
        </span>
        <span>
          <span className="font-bold text-seller">{t("store")}</span>{" "}
          {t("side", {
            entries: card.respondent_side.entries,
            proofs: card.respondent_side.proofs,
          })}
        </span>
        <span className="flex-1" />
        <span className="font-bold text-text">{t("open")} ›</span>
      </span>
    </Link>
  );
}

function PostActions({
  post,
  people,
  signedIn,
}: {
  post: Post;
  people: number;
  signedIn: boolean;
}) {
  const t = useTranslations("post.actions");
  const [upvoted, setUpvoted] = useState(post.viewer.upvoted);
  const [saved, setSaved] = useState(post.viewer.saved);
  const [copied, setCopied] = useState(false);
  const upvotes = post.counts.upvotes + (upvoted ? 1 : 0) - (post.viewer.upvoted ? 1 : 0);
  const toggle = async (kind: "upvote" | "save", on: boolean, set: (v: boolean) => void) => {
    set(on);
    await reactPost(post.id, kind, on).catch(() => set(!on));
  };
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      if (signedIn) await reactPost(post.id, "share", true).catch(() => undefined);
    } catch {
      setCopied(false);
    }
  };
  const btn =
    "inline-flex h-8 items-center gap-1.5 rounded-md border-0 bg-transparent px-2 text-[13px] font-bold text-text-soft hover:bg-panel2 disabled:opacity-60";
  return (
    <div className="flex flex-wrap items-center gap-1 border-t border-line2 px-3 py-2">
      <button
        type="button"
        className={cn(btn, upvoted && "text-green")}
        aria-pressed={upvoted}
        disabled={!signedIn || post.viewer.is_author}
        onClick={() => void toggle("upvote", !upvoted, setUpvoted)}
      >
        <Icon name="check" size={14} /> {t("useful", { n: upvotes })}
      </button>
      <button
        type="button"
        className={cn(btn, saved && "text-text")}
        aria-pressed={saved}
        disabled={!signedIn}
        onClick={() => void toggle("save", !saved, setSaved)}
      >
        <Icon name="bookmark" size={14} /> {saved ? t("saved") : t("save")}
      </button>
      <button type="button" className={btn} onClick={() => void share()}>
        <Icon name="share" size={14} /> {copied ? t("copied") : t("share")}
      </button>
      <span className="flex-1" />
      <span className="px-2 font-mono text-[12px] text-muted">
        {t("count", { comments: post.counts.comments, people })}
      </span>
    </div>
  );
}

function Aside({
  post,
  community,
  related,
  people,
  signedIn,
  now,
}: {
  post: Post;
  community: Community | null;
  related: PostCard[];
  people: number;
  signedIn: boolean;
  now: number;
}) {
  const t = useTranslations("post.aside");
  const format = useFormatter();
  const locale = useLocale();
  const ago = useAgo();
  const [following, setFollowing] = useState(post.viewer.following || post.viewer.is_author);
  const [rules, setRules] = useState(false);
  const toggle = async () => {
    const next = !following;
    setFollowing(next);
    const out = await followPost(post.id, next).catch(() => null);
    if (out) setFollowing(out.following);
    else setFollowing(!next);
  };
  const kicker = "font-mono text-[11px] tracking-[0.12em] text-muted uppercase";
  return (
    <div className="flex flex-col gap-5" data-testid="post-aside">
      <section className="rounded-xl border border-line bg-panel p-4">
        <div className="flex items-center">
          <span className={cn(kicker, "text-red")}>{t("this")}</span>
          <span className="flex-1" />
          <span className="font-mono text-[11px] text-muted">{ago(post.created_at, now)}</span>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-0 overflow-hidden rounded-md border border-line">
          {(
            [
              ["replies", post.counts.comments],
              ["people", people],
              ["useful", post.counts.upvotes],
            ] as const
          ).map(([k, n]) => (
            <div key={k} className="border-e border-line px-3 py-2 last:border-e-0">
              <dd className="m-0 font-mono text-[20px] font-bold">
                {format.number(n, { notation: n >= 1000 ? "compact" : "standard" })}
              </dd>
              <dt className="text-[11.5px] text-muted">{t(`stats.${k}`)}</dt>
            </div>
          ))}
        </dl>
        {signedIn ? (
          <Button
            variant="secondary"
            className="mt-3 w-full"
            aria-pressed={following}
            onClick={() => void toggle()}
            data-testid="post-follow"
          >
            <Icon name="bell" size={14} /> {following ? t("following") : t("follow")}
          </Button>
        ) : null}
        <p className="mt-2 mb-0 text-[12px] text-muted">
          {post.viewer.is_author ? t("yoursNote") : t("followNote")}
        </p>
      </section>

      {post.kind === "question" ? (
        <section>
          <h3 className={cn(kicker, "m-0")}>{t("good.k")}</h3>
          <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0 text-[13px]">
            {GOOD.map((k) => (
              <li key={k} className="flex gap-2">
                <Icon
                  name={k === "noLabel" ? "close" : "check"}
                  size={14}
                  className={k === "noLabel" ? "mt-0.5 text-muted" : "mt-0.5 text-green"}
                />
                <span>
                  <strong>{t(`good.${k}.b`)}</strong> {t(`good.${k}.text`)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section>
          <h3 className={cn(kicker, "m-0")}>{t("counts.k")}</h3>
          <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0 text-[13px]">
            {COUNTS.map((k) => (
              <li key={k} className="flex gap-2">
                <Icon
                  name={k === "counted" ? "check" : "close"}
                  size={14}
                  className={k === "counted" ? "mt-0.5 text-green" : "mt-0.5 text-muted"}
                />
                <span>
                  <strong>{t(`counts.${k}.b`)}</strong> {t(`counts.${k}.text`)}
                </span>
              </li>
            ))}
          </ul>
          <Link
            href={ROUTES.newClaim}
            className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-red text-[13.5px] font-bold text-text no-underline"
          >
            <Icon name="plus" size={14} className="text-red" /> {t("file")}
          </Link>
        </section>
      )}

      {community ? (
        <section>
          <h3 className={cn(kicker, "m-0")}>{community.name}</h3>
          {community.description ? (
            <p className="mt-2 mb-0 text-[13px] leading-[1.5]">{community.description}</p>
          ) : null}
          <p className="mt-1 mb-0 text-[12px] text-muted">
            {t("members", {
              n: format.number(community.member_count, {
                notation: community.member_count >= 1000 ? "compact" : "standard",
              }),
            })}
            {(community.animateurs ?? []).length > 0
              ? ` · ${t("animatedBy", { names: (community.animateurs ?? []).map((a) => `@${a.nickname.replace(/^@/, "")}`).join(", ") })}`
              : ""}
          </p>
          <button
            type="button"
            aria-expanded={rules}
            onClick={() => setRules(!rules)}
            className="mt-2 flex w-full items-center border-0 bg-transparent p-0 text-start text-[13.5px] font-bold text-text"
          >
            {t("rules.title")}
            <span className="flex-1" />
            <Icon name="chevronDown" size={14} className={rules ? "rotate-180" : undefined} />
          </button>
          {rules ? (
            <ol className="m-0 mt-2 ps-5 text-[13px] leading-[1.5] text-text-soft">
              {RULES.map((r) => (
                <li key={r}>{t(`rules.${r}`)}</li>
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}

      {related.length > 0 ? (
        <section>
          <h3 className={cn(kicker, "m-0")}>{t("related")}</h3>
          <ul className="m-0 mt-2 flex list-none flex-col gap-3 p-0">
            {related.map((r) => (
              <li key={r.id} className="flex gap-3">
                <span className="w-6 shrink-0 text-end font-mono text-[14px] font-bold">
                  {r.counts.comments}
                </span>
                <Link
                  href={postHref(r.id)}
                  className="text-[13.5px] font-bold text-text no-underline hover:underline"
                  lang={r.language ?? locale}
                >
                  {r.title || r.body_preview}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
