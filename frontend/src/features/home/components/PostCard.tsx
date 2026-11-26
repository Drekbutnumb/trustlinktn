"use client";

import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";

import { SharedProduct, StoreMini } from "@/components/brand";
import { usePresentValue } from "@/components/motion";
import { Icon, useDismiss, type IconName } from "@/components/ui";
import {
  AuthorName,
  deletePost,
  EditedMark,
  report,
  SharedDispute,
  StoreMentions,
  undoHidePost,
  useReportReasons,
} from "@/features/post";
import { Link, useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { photoFactOf, type PhotoFact } from "@/lib/photo-facts";
import { postHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  explainPost,
  hidePostAsAnimateur,
  pinPost,
  reactToPost,
  setPostNotInterested,
  type FeedReason,
  type PostCard as Post,
} from "../api";
import { FEED_REASONS } from "../data";
import styles from "../home.module.css";
import { agoOf } from "../rules";

const HIDE_REASONS = ["personal_info", "accusation", "spam"] as const;
const RESTORE_GONE = ["not_hidden_by_you", "not_visible", "not_animateur", "conflict"];

type MenuView = "menu" | "report" | "hide" | "delete";

export function PostCard({
  post,
  now,
  signedIn,
  animateur = false,
}: {
  post: Post;
  now: Date;
  signedIn: boolean;
  animateur?: boolean;
}) {
  const t = useTranslations("home.post");
  const why = useTranslations("home.post.why");
  const format = useFormatter();
  const reasons = useReportReasons();
  const [upvoted, setUpvoted] = useState(post.viewer.upvoted);
  const [saved, setSaved] = useState(post.viewer.saved);
  const [copied, setCopied] = useState(false);
  const [pinned, setPinned] = useState(post.pinned);
  const [hidden, setHidden] = useState(false);
  const [canRestore, setCanRestore] = useState(true);
  const [gone, setGone] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [reported, setReported] = useState(post.viewer.reported);
  const [whyLine, setWhyLine] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuView | null>(null);
  const menuRef = useRef<HTMLSpanElement>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useDismiss(menu !== null, closeMenu, menuRef);
  const layer = usePresentValue(menu);
  const shown = layer.value;
  const upvotes = post.counts.upvotes + (upvoted ? 1 : 0) - (post.viewer.upvoted ? 1 : 0);
  const href = postHref(post.id);
  const ago = agoOf(post.created_at, now);
  const agoText =
    ago.key === "date"
      ? format.dateTime(ago.values.date, { day: "2-digit", month: "2-digit" })
      : ago.key === "minutes" || ago.key === "hours"
        ? t(`ago.${ago.key}`, ago.values)
        : t(`ago.${ago.key}`);
  const store = post.author.kind === "store";
  const mine = post.viewer.is_author;

  const toggle = async (kind: "upvote" | "save", on: boolean, set: (v: boolean) => void) => {
    set(on);
    await reactToPost(post.id, kind, on).catch(() => set(!on));
  };
  const say = (words: string) => {
    setNotice(words);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const reasonText = (r: FeedReason) => {
    const p = r.params as Record<string, unknown>;
    const handle =
      typeof p.handle === "string" && p.handle ? `@${p.handle.replace(/^@/, "")}` : null;
    const values = {
      community: typeof p.community === "string" ? p.community : post.community.name,
      store: handle ?? why("thisStore"),
    };
    const code = FEED_REASONS.find((c) => c === r.code);
    return code ? why(code, values) : r.message;
  };

  if (deleted) {
    return (
      <div
        role="status"
        className="rounded-lg border border-dashed border-line px-4 py-3 text-[13px] text-muted"
        data-testid="post-card-deleted"
      >
        {t("own.deleted")}
      </div>
    );
  }
  if (gone) {
    return (
      <div
        className="flex items-center gap-3 rounded-lg border border-dashed border-line px-4 py-3 text-[13px] text-muted"
        data-testid="post-card-gone"
      >
        <span className="flex-1">{t("reader.goneLine")}</span>
        <button
          type="button"
          className="bg-transparent p-0 text-[13px] font-bold text-text underline-offset-2 hover:underline"
          onClick={() => {
            setGone(false);
            void setPostNotInterested(post.id, false).catch(() => setGone(true));
          }}
        >
          {t("reader.undo")}
        </button>
      </div>
    );
  }

  const item = (icon: IconName, label: string, run: () => void, testId?: string) => (
    <button
      type="button"
      role="menuitem"
      className={styles.menuItem}
      onClick={run}
      data-testid={testId}
    >
      <Icon name={icon} size={15} strokeWidth={2.2} />
      {label}
    </button>
  );

  const headerRight = (
    <>
      {post.has_accepted_answer ? (
        <span className={cn(styles.badge, "h-7 text-green")} data-border="ok">
          <Icon name="check" size={13} strokeWidth={2.6} />
          {t("accepted")}
        </span>
      ) : post.kind === "question" && post.counts.comments === 0 ? (
        <span className={cn(styles.chip, "h-7")}>{t("unanswered")}</span>
      ) : post.shared_dispute ? (
        <span className={cn(styles.chip, "h-7 gap-1 text-text")}>
          <Icon name="clipboard" size={12} strokeWidth={2.4} />
          {t("shared")}
        </span>
      ) : null}
      {pinned ? (
        <span className={cn(styles.chip, "h-7 gap-1 text-text")}>
          <Icon name="pin" size={12} strokeWidth={2.4} />
          {t("pinned")}
        </span>
      ) : null}
      {signedIn ? (
        <span ref={menuRef} className="relative">
          <button
            type="button"
            aria-label={t("reader.menu")}
            aria-expanded={menu !== null}
            onClick={() => setMenu((m) => (m ? null : "menu"))}
            className={styles.iconBtn}
            data-testid="post-card-menu"
          >
            <Icon name="more" size={18} strokeWidth={3} />
          </button>
          {layer.mounted ? (
            <span
              {...layer.props}
              role="menu"
              className={cn(styles.menu, "top-10 tl-popover tl-origin-top-end")}
            >
              {shown === "menu" ? (
                <>
                  {mine ? (
                    <>
                      <Link href={`${href}?edit=1`} role="menuitem" className={styles.menuItem}>
                        <Icon name="pencil" size={15} strokeWidth={2.2} />
                        {t("own.edit")}
                      </Link>
                      {item("close", t("own.delete"), () => setMenu("delete"))}
                    </>
                  ) : (
                    <>
                      {item("flag", reported ? t("reader.reported") : t("reader.report"), () =>
                        reported ? setMenu(null) : setMenu("report"),
                      )}
                      {item(
                        "eyeOff",
                        t("reader.notInterested"),
                        () => {
                          setMenu(null);
                          setGone(true);
                          void setPostNotInterested(post.id, true).catch(() => setGone(false));
                        },
                        "post-not-interested",
                      )}
                    </>
                  )}
                  {item(
                    "info",
                    t("reader.why"),
                    async () => {
                      setMenu(null);
                      const out = await explainPost(post.id).catch(() => null);
                      setWhyLine(out ? out.map(reasonText).join(" · ") : t("reader.whyFailed"));
                    },
                    "post-why",
                  )}
                  {animateur && !mine ? (
                    <>
                      <span className="mt-1 block border-t border-line2 px-2.5 pt-2 pb-1 font-mono text-[11.5px] font-bold tracking-[0.12em] text-text uppercase tl-kick">
                        {t("animateur.menu")}
                      </span>
                      {item("pin", pinned ? t("animateur.unpin") : t("animateur.pin"), async () => {
                        setMenu(null);
                        const next = !pinned;
                        setPinned(next);
                        await pinPost(post.id, next).catch(() => setPinned(!next));
                      })}
                      {item("eyeOff", t("animateur.hideMenu"), () => setMenu("hide"))}
                    </>
                  ) : null}
                </>
              ) : shown === "report" ? (
                <>
                  <span className="block px-2.5 py-1.5 text-[12.5px] text-muted">
                    {t("reader.reportWhy")}
                  </span>
                  {reasons.map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={async () => {
                        setMenu(null);
                        await report("post", post.id, r.code).then(
                          () => setReported(true),
                          () => say(t("reader.failed")),
                        );
                      }}
                    >
                      {r.label}
                    </button>
                  ))}
                </>
              ) : shown === "hide" ? (
                HIDE_REASONS.map((reason) =>
                  item("eyeOff", t(`animateur.hide.${reason}`), async () => {
                    setMenu(null);
                    setHidden(true);
                    setCanRestore(true);
                    await hidePostAsAnimateur(post.id, reason).catch(() => setHidden(false));
                  }),
                )
              ) : (
                <>
                  <span className="block px-2.5 py-1.5 text-[12.5px] leading-[1.45] text-muted">
                    {t("own.deleteWhy")}
                  </span>
                  <button
                    type="button"
                    role="menuitem"
                    className={cn(styles.menuItem, "text-red-text")}
                    data-testid="post-card-delete-confirm"
                    onClick={async () => {
                      setMenu(null);
                      await deletePost(post.id).then(
                        () => setDeleted(true),
                        () => say(t("reader.failed")),
                      );
                    }}
                  >
                    {t("own.deleteConfirm")}
                  </button>
                  {item("arrowLeft", t("own.keep"), () => setMenu("menu"))}
                </>
              )}
            </span>
          ) : null}
        </span>
      ) : null}
    </>
  );

  return (
    <article
      className={styles.card}
      data-testid="post-card"
      data-post-id={post.id}
      data-mine={mine ? "true" : undefined}
      aria-label={post.title || post.body_preview}
    >
      <div className="px-5 max-[640px]:px-3.5">
        {store ? (
          <header className="relative border-b border-line2 pt-3.5 pb-3">
            <StoreMini
              kind="store"
              name={post.author.store?.name ?? post.author.display_name}
              initials={(post.author.store?.name ?? post.author.display_name)
                .replace(/^@/, "")
                .slice(0, 2)
                .toUpperCase()}
              coverUrl={post.author.store?.cover_url}
              logoUrl={post.author.store?.logo_url}
              tint={post.author.store?.tint_code}
              href={post.author.store?.slug ? storeHref(post.author.store.slug) : null}
              badges={
                <>
                  {post.author.store?.verified ? (
                    <span role="img" aria-label={t("verifiedStore")} className="flex text-red-text">
                      <Icon name="verify" size={14} strokeWidth={2.4} />
                    </span>
                  ) : null}
                  {post.shared_dispute?.poster_role ? (
                    <span className={cn(styles.chip, "h-6 text-[11.5px]")}>
                      {t(`role.${post.shared_dispute.poster_role}`)}
                    </span>
                  ) : null}
                  <span className="text-[13px] text-muted">
                    {t("in")}{" "}
                    <strong className="text-text">
                      <bdi>#{post.community.name}</bdi>
                    </strong>
                  </span>
                </>
              }
              meta={
                <div className="flex items-center gap-1.5 font-mono text-[11.5px] text-faint">
                  {agoText}
                  <EditedMark at={post.edited_at} />
                </div>
              }
              aside={headerRight}
            />
          </header>
        ) : (
          <header className="flex items-center gap-3 border-b border-line2 py-3.5">
            <span
              aria-hidden="true"
              className={cn(
                styles.mark,
                "size-[38px] text-[13px]",
                store ? "rounded-tile" : "rounded-full border border-line bg-transparent",
              )}
            >
              {post.author.display_name
                .replace(/^@/, "")
                .slice(0, store ? 2 : 1)
                .toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[14px]">
                <AuthorName author={post.author} className="text-text" />
                {store && post.author.store?.verified ? (
                  <span role="img" aria-label={t("verifiedStore")} className="flex text-red-text">
                    <Icon name="verify" size={14} strokeWidth={2.4} />
                  </span>
                ) : null}
                {post.shared_dispute?.poster_role ? (
                  <span className={cn(styles.chip, "h-6 text-[11.5px]")}>
                    {t(`role.${post.shared_dispute.poster_role}`)}
                  </span>
                ) : null}
                <span className="text-[13px] text-muted">
                  {t("in")}{" "}
                  <strong className="text-text">
                    <bdi>#{post.community.name}</bdi>
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[11.5px] text-faint">
                {agoText}
                <EditedMark at={post.edited_at} />
              </div>
            </div>
            {headerRight}
          </header>
        )}
        {hidden ? (
          <p
            className="mt-3 mb-0 flex flex-wrap items-center gap-2.5 rounded-md border border-dashed border-line px-3 py-2 text-[13px] text-muted"
            data-testid="post-card-hidden"
          >
            <Icon name="eyeOff" size={14} strokeWidth={2.2} />
            <span className="min-w-[200px] flex-1">{t("animateur.hiddenLine")}</span>
            {canRestore ? (
              <button
                type="button"
                className="border-0 bg-transparent p-0 text-[13px] font-bold text-text underline-offset-2 hover:underline"
                onClick={async () => {
                  try {
                    await undoHidePost(post.id);
                    setHidden(false);
                  } catch (e) {
                    if (e instanceof ApiError && e.is(...RESTORE_GONE)) setCanRestore(false);
                    say(t("reader.failed"));
                  }
                }}
              >
                {t("animateur.restore")}
              </button>
            ) : null}
          </p>
        ) : null}
        {whyLine ? (
          <p className="mt-3 mb-0 text-[13px] leading-[1.5] text-muted" data-testid="post-why-line">
            {t.rich("reader.whyLine", {
              why: whyLine,
              strong: (c) => <strong className="text-text">{c}</strong>,
            })}
          </p>
        ) : null}

        {post.title ? (
          <h3 className="m-0 mt-3.5 font-display text-[17.5px] leading-[1.3] font-bold" dir="auto">
            {post.title}
          </h3>
        ) : null}
        {post.body_preview ? (
          <p className={cn("mt-1.5 mb-0 text-[14.5px] leading-[1.6]", styles.clamp)} dir="auto">
            {post.body_preview}
          </p>
        ) : null}
        {post.shared_dispute ? <SharedDispute shared={post.shared_dispute} /> : null}
        {post.shared_product ? <SharedProduct shared={post.shared_product} /> : null}
        {post.media.length > 0 && post.media[0].thumb_url ? (
          <div className="mt-3 flex items-end gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.media[0].thumb_url}
              alt=""
              className="max-h-[280px] min-w-0 flex-1 rounded-tile border border-line object-cover"
            />
            {post.media_count > 1 ? (
              <span className={cn(styles.chip, "h-7 shrink-0")}>
                {t("morePhotos", { n: post.media_count - 1 })}
              </span>
            ) : null}
          </div>
        ) : null}
        {post.media.length > 0 && photoFactOf(post.media[0].facts) ? (
          <PhotoFactLine fact={photoFactOf(post.media[0].facts)!} />
        ) : null}
        {post.price ? (
          <p
            className="mt-2.5 mb-0 font-display text-[20px] font-bold"
            data-testid="post-card-price"
          >
            {format.number(Number(post.price), { maximumFractionDigits: 3 })} {post.currency}
          </p>
        ) : null}
        <StoreMentions mentions={post.mentions} />
        {reported ? (
          <p className="mt-2.5 mb-0 text-[12.5px] text-muted" role="status">
            {t("reader.reportedLine")}
          </p>
        ) : null}
        {notice ? (
          <p className="mt-2.5 mb-0 text-[12.5px] text-muted" role="status">
            {notice}
          </p>
        ) : null}

        <footer className="mt-3.5 flex flex-wrap items-center gap-1 border-t border-line2 py-2.5">
          <Link href={href} className={cn(styles.flat, "no-underline")}>
            <Icon name="message" size={15} strokeWidth={2.2} />
            {post.kind === "question"
              ? t("answers", { n: post.counts.comments })
              : t("comments", { n: post.counts.comments })}
          </Link>
          <button
            type="button"
            className={cn(styles.flat, upvoted && "text-text")}
            aria-pressed={upvoted}
            disabled={!signedIn}
            onClick={() => void toggle("upvote", !upvoted, setUpvoted)}
          >
            <Icon name="check" size={15} strokeWidth={2.4} />
            {t("useful", { n: upvotes })}
          </button>
          <button
            type="button"
            className={cn(styles.flat, saved && "text-text")}
            aria-pressed={saved}
            disabled={!signedIn}
            onClick={() => void toggle("save", !saved, setSaved)}
          >
            <Icon name="bookmark" size={15} strokeWidth={2.2} />
            {saved ? t("saved") : t("save")}
          </button>
          <button
            type="button"
            className={styles.flat}
            onClick={async () => {
              await navigator.clipboard
                ?.writeText(`${window.location.origin}${href}`)
                .catch(() => undefined);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
          >
            <Icon name="share" size={15} strokeWidth={2.2} />
            {copied ? t("copied") : t("share")}
          </button>
          <span className="flex-1" />
          <Link href={href} className={cn(styles.flat, "font-bold text-text no-underline")}>
            {t("open")} ›
          </Link>
        </footer>
      </div>
    </article>
  );
}

function PhotoFactLine({ fact }: { fact: PhotoFact }) {
  const t = useTranslations("home.post");
  return (
    <p
      className="mt-2 mb-0 flex items-center gap-1.5 text-[13px] text-muted"
      data-testid="photo-fact"
    >
      <Icon name="picture" size={14} strokeWidth={2.1} />
      <span>
        {t.rich(`photoFact.${fact.kind}`, {
          store: fact.store,
          link: (chunks) => (
            <a
              href={fact.url}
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
  );
}
