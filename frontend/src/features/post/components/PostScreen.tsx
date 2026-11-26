"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { SharedProduct, StoreMini } from "@/components/brand";
import { usePresentValue } from "@/components/motion";
import { Button, Icon, useDismiss } from "@/components/ui";
import { FactLinks } from "@/features/info";
import { AppPage } from "@/features/shell";
import { Link, useRouter, useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { useMe } from "@/lib/api/hooks";
import { useAuth } from "@/lib/auth";
import { isTransient, LoadFailure } from "@/lib/load";
import { photoFactsOf } from "@/lib/photo-facts";
import { postHref, ROUTES, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  acceptAnswer,
  deletePost,
  editPost,
  followCommunity,
  followPost,
  getComments,
  getCommunity,
  getPost,
  getRelated,
  reactPost,
  report,
  type Comment,
  type Community,
  type Post,
  type PostCard,
  type Sort,
} from "../api";
import { useReportReasons, useTextCheck } from "../hooks";
import { citableNames, peopleOf } from "../rules";
import { CommentItem } from "./CommentItem";
import { AuthorName, EditedMark, StoreMentions, TextCheckLine } from "./community-parts";
import { Composer } from "./Composer";
import { Chip, initials, nameOf, Picture, useAgo } from "./parts";
import { SharedDispute } from "./SharedDispute";

const SORTS: readonly Sort[] = ["best", "new"];
const COUNTS = ["told", "notCounted", "counted"] as const;
const GOOD = ["lived", "accepted", "noLabel"] as const;
const RULES = ["facts", "noNames", "order", "level"] as const;

export function PostScreen({ id }: { id: string }) {
  const t = useTranslations("post");
  const router = useRouter();
  const { me } = useMe();
  const auth = useAuth();
  const ready = !auth.isRestoring;
  const who = auth.isSignedIn;
  const [now] = useState(() => Date.now());
  const [post, setPost] = useState<Post | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [round, setRound] = useState(0);
  const [community, setCommunity] = useState<Community | null>(null);
  const [related, setRelated] = useState<PostCard[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("best");
  const [loaded, setLoaded] = useState<string | null>(null);
  const editParam = useSearchParams().get("edit") === "1";
  const [editing, setEditing] = useState(editParam);
  const [deleted, setDeleted] = useState(false);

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
        if (isTransient(e)) setFailure(e);
        else setFailed(e instanceof ApiError ? e.code : "error");
      },
    );
    return () => controller.abort();
  }, [id, ready, who, round]);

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

  if (failure && !post) {
    return (
      <AppPage title={t("title")} narrow>
        <LoadFailure
          error={failure}
          onRetry={() => {
            setFailure(null);
            setRound((n) => n + 1);
          }}
        />
      </AppPage>
    );
  }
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
  const join = async (on: boolean) => {
    if (!community) return;
    const was = community;
    setCommunity({ ...was, viewer: { ...was.viewer, following: on } });
    await followCommunity(post.community.slug, on).catch(() => setCommunity(was));
  };
  const animateurs = (community?.animateurs ?? []).map((a) => a.nickname.replace(/^@/, ""));
  const isAnimateur = community?.viewer.is_animateur ?? false;
  const pinned = comments.filter((c) => c.pinned && !c.parent_id);
  const rest = comments.filter((c) => !(c.pinned && !c.parent_id));
  const names = comments
    .flatMap((c) => [c, ...(c.replies ?? [])])
    .map((c) => c.author?.display_name ?? "");
  const respondent = post.shared_dispute?.card?.respondent;
  const citable = citableNames(
    [
      post.author.kind === "user"
        ? post.author.display_name
        : post.author.store?.verified
          ? post.author.store.handle
          : null,
      ...animateurs,
      respondent?.kind === "store" && respondent.owner_verified ? respondent.handle : null,
    ],
    me?.nickname ?? "",
  );
  const ctx = {
    post,
    animateurs,
    isAnimateur,
    signedIn,
    now,
    sort,
    citable,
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
          title={t("back")}
          className="grid size-10 shrink-0 place-items-center rounded-tile border border-line bg-transparent text-text hover:bg-panel2"
        >
          <Icon name="arrowLeft" size={17} />
        </button>
      }
      titleExtra={
        <span className="flex items-center gap-3 min-[1181px]:absolute min-[1181px]:end-0 min-[1181px]:top-[26px] min-[1181px]:h-10">
          <span className="text-[13.5px] text-muted">
            {t("in")}{" "}
            <strong className="text-text">
              <bdi>#{post.community.name}</bdi>
            </strong>
          </span>
          {signedIn && community ? (
            <button
              type="button"
              aria-pressed={community.viewer.following}
              onClick={() => void join(!community.viewer.following)}
              className={cn(
                "h-[34px] shrink-0 rounded-full border bg-transparent px-[13px] text-[13px] font-bold hover:bg-panel2",
                community.viewer.following ? "border-line text-muted" : "border-line-hi text-text",
              )}
            >
              {community.viewer.following ? t("member") : t("join")}
            </button>
          ) : null}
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
      {deleted ? (
        <p
          role="status"
          className="mt-[18px] mb-0 rounded-xl border border-dashed border-line-hi px-5 py-6 text-[14px] text-muted"
          data-testid="post-deleted"
        >
          {t("own.deleted")}{" "}
          <Link href={`${ROUTES.home}?feed=community`} className="font-bold text-text">
            {t("own.back")} ›
          </Link>
        </p>
      ) : (
        <article
          className="relative mt-[18px] overflow-hidden rounded-xl border border-line bg-panel"
          data-testid="post"
          aria-label={post.title || t("title")}
        >
          <PostHead
            post={post}
            now={now}
            signedIn={signedIn}
            onEdit={() => setEditing(true)}
            onDeleted={() => setDeleted(true)}
          />
          <div className="px-[22px] pb-3 max-[640px]:px-3.5">
            {editing && post.viewer.is_author && post.status === "visible" ? (
              <PostEdit
                post={post}
                onCancel={() => setEditing(false)}
                onSaved={(next) => {
                  setPost(next);
                  setEditing(false);
                }}
              />
            ) : (
              <>
                {post.title ? (
                  <h2
                    className="m-0 mt-5 font-display text-[25px] leading-[1.22] font-bold tracking-[-0.02em]"
                    dir="auto"
                  >
                    {post.title}
                  </h2>
                ) : null}
                {post.body ? (
                  <p
                    className={cn(
                      "mb-0 whitespace-pre-line",
                      post.title
                        ? "mt-2.5 text-[15.5px] leading-[1.6] text-text-soft"
                        : "mt-5 text-[19px] leading-[1.5] tracking-[-0.005em] text-text",
                    )}
                    dir="auto"
                  >
                    {post.body}
                  </p>
                ) : null}
              </>
            )}
            <StoreMentions mentions={post.mentions} />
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
            {photoFactsOf(post.media).map((f) => (
              <p
                key={`${f.kind}:${f.url}`}
                className="mt-2 mb-0 flex items-center gap-1.5 text-[13px] text-muted"
                data-testid="photo-fact"
              >
                <Icon name="picture" size={14} strokeWidth={2.1} />
                <span>
                  {t.rich(`photoFact.${f.kind}`, {
                    store: f.store,
                    link: (chunks) => (
                      <a
                        href={f.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-text underline-offset-2 hover:underline"
                      >
                        <bdi>{chunks}</bdi>
                      </a>
                    ),
                  })}
                </span>
              </p>
            ))}
            {post.shared_dispute ? <SharedDispute shared={post.shared_dispute} /> : null}
            {pinned.map((c) => (
              <div key={c.id} className="mt-3">
                <CommentItem comment={c} ctx={ctx} boxed />
              </div>
            ))}
            <PostActions
              post={post}
              people={peopleOf(post.author.display_name, names)}
              signedIn={signedIn}
            />
          </div>
          {me ? (
            <div className="border-t border-line2 bg-input py-2.5 ps-4 pe-3">
              <Composer
                postId={post.id}
                me={`@${(me.nickname ?? me.display_name ?? "").replace(/^@/, "")}`}
                citable={citable}
                onPosted={onPosted}
              />
            </div>
          ) : (
            <p className="m-0 border-t border-line2 bg-input px-[22px] py-3 text-[13.5px] text-muted">
              <Link href={`${ROUTES.signIn}?next=${encodeURIComponent(postHref(post.id))}`}>
                {t("signInToReply")}
              </Link>
            </p>
          )}
        </article>
      )}

      <section className="mt-[26px]" aria-labelledby="comments-title" data-testid="comments">
        <div className="flex items-center gap-3 border-b border-line2 pb-2.5">
          <h2
            id="comments-title"
            className="m-0 font-display text-[19px] font-bold tracking-[-0.01em]"
          >
            {post.shared_dispute
              ? t("comments.titleShared", { n: post.counts.comments })
              : t("comments.title", { n: post.counts.comments })}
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
                  "h-[30px] rounded-full border px-[11px] text-[12.5px] font-bold",
                  sort === s
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-muted hover:text-text",
                )}
              >
                {t(`comments.sort.${s}`)}
              </button>
            ))}
          </div>
        </div>
        {loaded !== key ? null : rest.length === 0 && pinned.length === 0 ? (
          <p
            className="mt-3.5 mb-0 rounded-xl border border-dashed border-line-hi px-5 py-[34px] text-center text-[14.5px] text-muted"
            data-testid="comments-empty"
          >
            {t("comments.empty")}
          </p>
        ) : (
          <ul className="m-0 mt-1 flex list-none flex-col gap-2 p-0">
            {rest.map((c) => (
              <li key={c.id}>
                <CommentItem comment={c} ctx={ctx} />
              </li>
            ))}
          </ul>
        )}
        {cursor ? (
          <div className="mt-3.5 flex justify-center">
            <button
              type="button"
              onClick={() => void more()}
              className="h-9 rounded-full border border-line bg-transparent px-3.5 text-[13px] font-bold text-muted hover:text-text"
            >
              {t("comments.more")}
            </button>
          </div>
        ) : null}
      </section>
    </AppPage>
  );
}

function PostHead({
  post,
  now,
  signedIn,
  onEdit,
  onDeleted,
}: {
  post: Post;
  now: number;
  signedIn: boolean;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations("post");
  const ago = useAgo();
  const isStore = post.author.kind === "store";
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
  const kicker = "font-mono text-[10.5px] font-semibold tracking-[0.12em] uppercase";
  return (
    <header>
      <div className="flex items-center gap-2 border-b border-line2 bg-band-head py-2 ps-[22px] pe-3 max-[640px]:ps-3.5">
        <span className={cn(kicker, "text-muted")}>{t("kicker")}</span>
        <span className={cn(kicker, "text-text")}>
          · <bdi>#{post.community.name}</bdi>
        </span>
        <span className="font-mono text-[11.5px] text-faint">· {ago(post.created_at, now)}</span>
        <EditedMark at={post.edited_at} />
        <span className="flex-1" />
        {badge ? (
          <span
            className={cn(
              "inline-flex h-6 items-center gap-[5px] rounded-xs border px-2 text-[11.5px] font-bold whitespace-nowrap",
              badge === "accepted" ? "border-ok-line text-green" : "border-line-hi text-text",
            )}
            data-testid="post-badge"
          >
            {badge === "shared" || badge === "accepted" ? (
              <Icon name={badge === "shared" ? "clipboard" : "check"} size={12} />
            ) : null}
            {t(`badge.${badge}`)}
          </span>
        ) : null}
      </div>
      {isStore ? (
        <div className="px-[22px] pt-4 max-[640px]:px-3.5">
          <StoreMini
            kind="store"
            name={post.author.store?.name ?? nameOf(post.author)}
            initials={initials(post.author.store?.name ?? post.author.display_name)}
            coverUrl={post.author.store?.cover_url}
            logoUrl={post.author.store?.logo_url}
            tint={post.author.store?.tint_code}
            href={post.author.store?.slug ? storeHref(post.author.store.slug) : null}
            badges={
              <>
                {post.author.store?.verified ? (
                  <span role="img" aria-label={t("badge.store")} className="flex text-red-text">
                    <Icon name="verify" size={15} strokeWidth={2.4} />
                  </span>
                ) : null}
                {role === "reporter" ? <Chip tone="warn">{t("role.reporter")}</Chip> : null}
                {role === "store" ? <Chip tone="seller">{t("role.store")}</Chip> : null}
                {post.viewer.is_author ? <Chip tone="red">{t("yours")}</Chip> : null}
              </>
            }
            meta={
              post.shared_dispute || post.kind === "question" ? (
                <p className="m-0 text-[12.5px] text-muted">
                  {post.shared_dispute ? t("sharedLine") : t("asks")}
                </p>
              ) : null
            }
            aside={
              <PostMenu post={post} signedIn={signedIn} onEdit={onEdit} onDeleted={onDeleted} />
            }
          />
        </div>
      ) : (
        <div className="flex items-center gap-3 px-[22px] pt-4 max-[640px]:px-3.5">
          <span
            aria-hidden
            className={cn(
              "grid size-[46px] shrink-0 place-items-center font-display font-bold outline-[1.5px] outline-offset-2 outline-solid",
              isStore
                ? "bg-avatar-bg rounded-tile text-[15px] text-avatar-text outline-seller"
                : post.viewer.is_author
                  ? "rounded-full bg-[linear-gradient(135deg,var(--red),color-mix(in_srgb,var(--red)_53%,black))] text-[17px] text-white outline-buyer"
                  : "rounded-full border border-line bg-input text-[17px] text-text outline-buyer",
            )}
          >
            {initials(post.author.display_name)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-[7px]">
              <AuthorName
                author={post.author}
                label={nameOf(post.author)}
                className={cn("text-[15.5px]", isStore ? "text-seller" : "text-buyer")}
              />
              {role === "reporter" ? <Chip tone="warn">{t("role.reporter")}</Chip> : null}
              {role === "store" ? <Chip tone="seller">{t("role.store")}</Chip> : null}
              {post.viewer.is_author ? <Chip tone="red">{t("yours")}</Chip> : null}
            </div>
            {post.shared_dispute || post.kind === "question" ? (
              <p className="m-0 mt-0.5 text-[12.5px] text-muted">
                {post.shared_dispute ? t("sharedLine") : t("asks")}
              </p>
            ) : null}
          </div>
          <PostMenu post={post} signedIn={signedIn} onEdit={onEdit} onDeleted={onDeleted} />
        </div>
      )}
    </header>
  );
}

function PostMenu({
  post,
  signedIn,
  onEdit,
  onDeleted,
}: {
  post: Post;
  signedIn: boolean;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations("post");
  const tc = useTranslations("post.comment");
  const reasons = useReportReasons();
  const [open, setOpen] = useState<null | "menu" | "report" | "delete">(null);
  const [notice, setNotice] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(null), []);
  const say = (words: string) => {
    setNotice(words);
    window.setTimeout(() => setNotice(null), 4000);
  };
  useDismiss(open !== null, close, ref);
  const layer = usePresentValue(open);
  const shown = layer.value;
  const item =
    "flex min-h-[38px] items-center rounded-sm border-0 bg-transparent px-2.5 text-start text-[13.5px] font-semibold text-text hover:bg-panel2";
  const mine = signedIn && post.viewer.is_author;
  return (
    <div ref={ref} className="relative shrink-0 self-start">
      <button
        type="button"
        aria-label={tc("menu")}
        aria-expanded={open !== null}
        onClick={() => setOpen(open ? null : "menu")}
        className="grid size-[34px] place-items-center rounded-pill border-0 bg-transparent text-muted hover:bg-panel2"
      >
        <Icon name="more" size={18} />
      </button>
      {layer.mounted ? (
        <div
          {...layer.props}
          role="group"
          className="absolute end-0 top-[38px] z-20 flex w-[236px] tl-popover flex-col rounded-tile border border-line-hi bg-pop p-1.5 shadow-lg tl-origin-top-end"
        >
          {shown === "delete" ? (
            <>
              <p className="m-0 px-2.5 py-1.5 text-[12.5px] leading-[1.45] text-muted">
                {t("own.deleteWhy")}
              </p>
              <button
                type="button"
                className={cn(item, "text-red-text")}
                data-testid="post-delete-confirm"
                onClick={async () => {
                  await deletePost(post.id).then(onDeleted, () => say(tc("failed")));
                  setOpen(null);
                }}
              >
                {t("own.deleteConfirm")}
              </button>
              <button type="button" className={item} onClick={() => setOpen("menu")}>
                {t("own.keep")}
              </button>
            </>
          ) : shown === "menu" ? (
            <>
              {mine && post.status === "visible" ? (
                <button
                  type="button"
                  className={item}
                  onClick={() => {
                    setOpen(null);
                    onEdit();
                  }}
                >
                  {t("own.edit")}
                </button>
              ) : null}
              {mine ? (
                <button type="button" className={item} onClick={() => setOpen("delete")}>
                  {t("own.delete")}
                </button>
              ) : null}
              {signedIn && !post.viewer.is_author ? (
                <button type="button" className={item} onClick={() => setOpen("report")}>
                  {tc("report")}
                </button>
              ) : null}
              <button
                type="button"
                className={item}
                onClick={async () => {
                  await navigator.clipboard.writeText(window.location.href).then(
                    () => say(t("linkCopied")),
                    () => undefined,
                  );
                  setOpen(null);
                }}
              >
                {t("copyLink")}
              </button>
            </>
          ) : (
            <>
              <p className="m-0 px-2.5 py-1.5 text-[12.5px] text-muted">{tc("reportWhy")}</p>
              {reasons.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  className={item}
                  onClick={async () => {
                    await report("post", post.id, r.code).then(
                      () => say(tc("reported")),
                      () => say(tc("failed")),
                    );
                    setOpen(null);
                  }}
                >
                  {r.label}
                </button>
              ))}
            </>
          )}
        </div>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="absolute end-0 top-[38px] z-10 m-0 w-max max-w-[260px] rounded-sm border border-line bg-pop px-2.5 py-1.5 text-[12.5px] text-muted shadow-lg"
        >
          {notice}
        </p>
      ) : null}
    </div>
  );
}

function PostEdit({
  post,
  onSaved,
  onCancel,
}: {
  post: Post;
  onSaved: (p: Post) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("post.edit");
  const errors = useTranslations("errors.codes");
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(post.body);
  const [price, setPrice] = useState(post.price ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isStorePost = post.kind === "store_post";
  const check = useTextCheck(`${title}\n${body}`);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await editPost(post.id, {
        ...(title !== post.title ? { title: title.trim() } : {}),
        ...(body !== post.body ? { body: body.trim() } : {}),
        ...(isStorePost && price !== (post.price ?? "")
          ? { price: price.trim() ? price.trim().replace(",", ".") : null }
          : {}),
      });
      onSaved(next);
    } catch (e) {
      setError(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const field =
    "w-full rounded-md border border-line bg-input px-3 text-text outline-none focus:border-line-hi";
  return (
    <form
      className="mt-5 flex flex-col gap-2.5"
      data-testid="post-edit"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {post.title || !post.shared_dispute ? (
        <label className="flex flex-col gap-1 text-[12.5px] font-bold text-muted">
          {t("title")}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            className={cn(field, "h-11 font-display text-[18px] font-bold")}
          />
        </label>
      ) : null}
      <label className="flex flex-col gap-1 text-[12.5px] font-bold text-muted">
        {t("body")}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void save();
          }}
          rows={5}
          className={cn(field, "py-2 text-[15px] leading-[1.6] font-normal")}
        />
      </label>
      {isStorePost ? (
        <label className="flex max-w-[220px] flex-col gap-1 text-[12.5px] font-bold text-muted">
          {t("price")}
          <input
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="decimal"
            className={cn(field, "h-10 font-mono text-[14px]")}
          />
        </label>
      ) : null}
      <TextCheckLine check={check} title={title} text={`${title}\n${body}`} />
      {error ? (
        <p role="alert" className="m-0 text-[13px] text-red-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 text-[12px] text-faint">{t("note")}</span>
        <button
          type="button"
          onClick={onCancel}
          className="h-[34px] rounded-sm border-0 bg-transparent px-2.5 text-[13px] font-bold text-muted hover:bg-panel2 hover:text-text"
        >
          {t("cancel")}
        </button>
        <Button type="submit" size="sm" disabled={busy || (check !== null && !check.allowed)}>
          {t("save")}
        </Button>
      </div>
    </form>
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
    "inline-flex h-[34px] items-center gap-1.5 rounded-pill border-0 bg-transparent px-2.5 text-[13px] font-bold text-muted hover:bg-panel2 hover:text-text disabled:opacity-60 aria-pressed:bg-panel2 aria-pressed:text-text";
  return (
    <footer className="mt-3.5 flex flex-wrap items-center gap-1 border-t border-line2 pt-2.5">
      <button
        type="button"
        className={btn}
        aria-pressed={upvoted}
        disabled={!signedIn || post.viewer.is_author}
        onClick={() => void toggle("upvote", !upvoted, setUpvoted)}
      >
        <Icon name="check" size={15} /> {t("useful", { n: upvotes })}
      </button>
      <button
        type="button"
        className={btn}
        aria-pressed={saved}
        disabled={!signedIn}
        onClick={() => void toggle("save", !saved, setSaved)}
      >
        <Icon name="bookmark" size={15} /> {saved ? t("saved") : t("save")}
      </button>
      <button type="button" className={btn} onClick={() => void share()}>
        <Icon name="share" size={15} /> {copied ? t("copied") : t("share")}
      </button>
      <span className="flex-1" />
      <span className="font-mono text-[12px] text-faint">
        {post.shared_dispute
          ? t("count", { comments: post.counts.comments, people })
          : t("countAnswers", { comments: post.counts.comments, people })}
      </span>
    </footer>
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
  const kicker = "m-0 font-mono text-[11.5px] font-bold tracking-[0.12em] text-text uppercase tl-kick";
  const rule = (
    <span aria-hidden className="h-px flex-1 bg-[linear-gradient(90deg,var(--line),transparent)]" />
  );
  const lines =
    post.kind === "question"
      ? GOOD.map((k) => ({
          k,
          ok: k !== "noLabel",
          b: t(`good.${k}.b`),
          text: t(`good.${k}.text`),
        }))
      : COUNTS.map((k) => ({
          k,
          ok: k === "counted",
          b: t(`counts.${k}.b`),
          text: t(`counts.${k}.text`),
        }));
  return (
    <div className="flex flex-col gap-4" data-testid="post-aside">
      <section className="relative overflow-hidden rounded-lg border border-line bg-panel px-3.5 py-[13px]">
        <div className="flex items-center gap-2.5">
          <h3 className={cn(kicker, "text-red-text")}>{t("this")}</h3>
          <span className="flex-1" />
          <span className="font-mono text-[10.5px] text-faint">{ago(post.created_at, now)}</span>
        </div>
        <dl className="m-0 mt-2.5 grid grid-cols-3 overflow-hidden rounded-tile border border-line2 bg-input">
          {(
            [
              ["replies", post.counts.comments],
              ["people", people],
              ["useful", post.counts.upvotes],
            ] as const
          ).map(([k, n]) => (
            <div
              key={k}
              className="flex flex-col-reverse border-s border-line2 ps-[11px] pe-1.5 pt-[9px] pb-2 first:border-s-0"
            >
              <dt className="mt-px text-[11px] text-muted">{t(`stats.${k}`)}</dt>
              <dd className="m-0 font-display text-[20px] font-bold tracking-[-0.02em]">
                {format.number(n, { notation: n >= 1000 ? "compact" : "standard" })}
              </dd>
            </div>
          ))}
        </dl>
        {signedIn ? (
          <button
            type="button"
            aria-pressed={following}
            onClick={() => void toggle()}
            data-testid="post-follow"
            className={cn(
              "mt-2.5 flex h-[38px] w-full items-center justify-center gap-2 rounded-md border bg-transparent text-[13px] font-bold hover:bg-panel2",
              following ? "border-line text-muted" : "border-line-hi text-text",
            )}
          >
            <Icon name="bell" size={15} /> {following ? t("following") : t("follow")}
          </button>
        ) : null}
        <p className="mt-2 mb-0 text-[11.5px] leading-[1.45] text-faint">
          {post.viewer.is_author
            ? t("yoursNote")
            : !signedIn
              ? t("followNote")
              : following
                ? t("followingNote")
                : t("offNote")}
        </p>
      </section>

      <section className="px-1">
        <div className="flex items-center gap-2.5">
          <h3 className={kicker}>{post.kind === "question" ? t("good.k") : t("counts.k")}</h3>
          {rule}
        </div>
        <ul className="m-0 list-none p-0">
          {lines.map(({ k, ok, b, text }) => {
            return (
              <li key={k} className="mt-2.5 flex gap-2.5 text-[12.5px] leading-[1.45]">
                <span
                  aria-hidden
                  className={cn(
                    "mt-px grid size-[18px] shrink-0 place-items-center rounded-full border",
                    ok ? "border-ok-line text-green" : "border-line-hi text-muted",
                  )}
                >
                  <Icon name={ok ? "check" : "close"} size={11} />
                </span>
                <span>
                  <strong>{b}</strong> <span className="text-muted">{text}</span>
                </span>
              </li>
            );
          })}
        </ul>
        {post.shared_dispute ? (
          <Link
            href={ROUTES.newClaim}
            className="mt-3 flex h-[42px] items-center gap-3.5 rounded-tile border border-red-line ps-[11px] pe-3 text-[13.5px] font-bold text-text no-underline hover:border-red"
          >
            <span
              aria-hidden
              className="grid size-[22px] shrink-0 place-items-center rounded-full border-[1.5px] border-red-text text-red-text"
            >
              <Icon name="plus" size={11} />
            </span>
            {t("file")}
          </Link>
        ) : null}
      </section>

      {community ? (
        <section className="px-1">
          <div className="flex items-center gap-2.5">
            <h3 className={kicker}>
              <bdi>#{community.name}</bdi>
            </h3>
            {rule}
          </div>
          {community.description ? (
            <p className="mt-[9px] mb-0 text-[13px] leading-[1.5] text-text-soft">
              {community.description}
            </p>
          ) : null}
          <p className="mt-1.5 mb-0 text-[12px] text-muted">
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
            className="-mx-2 mt-2 flex w-[calc(100%+16px)] items-center gap-2.5 rounded-tile border-0 bg-transparent p-2 text-start text-[13.5px] font-bold text-text hover:bg-panel2"
          >
            <span className="flex-1">{t("rules.title")}</span>
            <Icon
              name="chevronDown"
              size={15}
              className={cn("motion-safe:transition-transform", rules && "rotate-180")}
            />
          </button>
          {rules ? (
            <ol className="m-0 ms-0.5 list-none border-s border-line ps-3">
              {RULES.map((r, i) => (
                <li key={r} className="flex gap-2.5 py-[5px] text-[12.5px] leading-[1.45]">
                  <span className="mt-[3px] font-mono text-[10.5px] font-semibold text-faint">
                    {i + 1}
                  </span>
                  <span className="text-text-soft">{t(`rules.${r}`)}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}

      {related.length > 0 ? (
        <section className="px-1">
          <div className="flex items-center gap-2.5">
            <h3 className={kicker}>{t("related")}</h3>
            {rule}
          </div>
          <ul className="m-0 -mx-2 mt-1.5 flex list-none flex-col p-0">
            {related.map((r) => (
              <li key={r.id}>
                <Link
                  href={postHref(r.id)}
                  className="flex items-start gap-2.5 rounded-tile p-2 text-text no-underline hover:bg-panel2"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-[30px] shrink-0 place-items-center rounded-pill border border-line2 bg-input font-mono text-[13px] font-semibold",
                      r.counts.comments ? "text-text" : "text-faint",
                    )}
                  >
                    {r.counts.comments}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className="line-clamp-2 text-[13px] leading-[1.35] font-semibold"
                      lang={r.language ?? locale}
                      dir="auto"
                    >
                      {r.title || r.body_preview}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] text-muted">
                      {r.shared_dispute
                        ? t("relatedMeta.comments", { n: r.counts.comments })
                        : t("relatedMeta.answers", { n: r.counts.comments })}
                      {r.has_accepted_answer ? ` · ${t("relatedMeta.accepted")}` : ""}
                      {r.shared_dispute ? ` · ${t("relatedMeta.shared")}` : ""}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <FactLinks withHow withCopy as="p" className="mx-1 text-[12px] leading-[1.8] text-faint" />
    </div>
  );
}
