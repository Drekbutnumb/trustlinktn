"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { SharedProduct } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { postHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { hidePostAsAnimateur, pinPost, reactToPost, type PostCard as Post } from "../api";
import styles from "../home.module.css";
import { agoOf } from "../rules";

/**
 * One post of the communities feed (drawing "community feed"): who wrote it and where, its title and
 * first lines, then the reactions (Utile, Enregistrer), share and open. Facts only: a community
 * post never names a person (the filters stop numbers and label words before it is published).
 */
export function PostCard({
  post,
  now,
  signedIn,
  animateur = false,
}: {
  post: Post;
  now: Date;
  signedIn: boolean;
  /** The reader animates this post's community: pin it, or hide it until a moderator decides. */
  animateur?: boolean;
}) {
  const t = useTranslations("home.post");
  const format = useFormatter();
  const [upvoted, setUpvoted] = useState(post.viewer.upvoted);
  const [saved, setSaved] = useState(post.viewer.saved);
  const [copied, setCopied] = useState(false);
  const [pinned, setPinned] = useState(post.pinned);
  const [hidden, setHidden] = useState(false);
  const [menu, setMenu] = useState(false);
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

  const toggle = async (kind: "upvote" | "save", on: boolean, set: (v: boolean) => void) => {
    set(on);
    await reactToPost(post.id, kind, on).catch(() => set(!on));
  };

  return (
    <article className={styles.card} data-testid="post-card" aria-label={post.title}>
      <div className="px-5 max-[640px]:px-3.5">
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
              <strong>{post.author.display_name}</strong>
              {store && post.author.store?.verified ? (
                <span role="img" aria-label={t("verifiedStore")} className="flex text-red-text">
                  <Icon name="verify" size={14} strokeWidth={2.4} />
                </span>
              ) : null}
              <span className="text-[13px] text-muted">
                {t("in")} <strong className="text-text">#{post.community.name}</strong>
              </span>
            </div>
            <div className="font-mono text-[11.5px] text-faint">{agoText}</div>
          </div>
          {post.has_accepted_answer ? (
            <span className={cn(styles.badge, "h-7 text-green")} data-border="ok">
              <Icon name="check" size={13} strokeWidth={2.6} />
              {t("accepted")}
            </span>
          ) : post.kind === "question" && post.counts.comments === 0 ? (
            <span className={cn(styles.chip, "h-7")}>{t("unanswered")}</span>
          ) : null}
          {pinned ? (
            <span className={cn(styles.chip, "h-7 gap-1 text-text")}>
              <Icon name="pin" size={12} strokeWidth={2.4} />
              {t("pinned")}
            </span>
          ) : null}
          {animateur ? (
            <span className="relative">
              <button
                type="button"
                aria-label={t("animateur.menu")}
                aria-expanded={menu}
                onClick={() => setMenu((m) => !m)}
                className={styles.iconBtn}
              >
                <Icon name="more" size={18} strokeWidth={3} />
              </button>
              {menu ? (
                <span role="menu" className={cn(styles.menu, "top-10")}>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={async () => {
                      setMenu(false);
                      const next = !pinned;
                      setPinned(next);
                      await pinPost(post.id, next).catch(() => setPinned(!next));
                    }}
                  >
                    <Icon name="pin" size={15} strokeWidth={2.2} />
                    {pinned ? t("animateur.unpin") : t("animateur.pin")}
                  </button>
                  {(["personal_info", "accusation", "spam"] as const).map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={async () => {
                        setMenu(false);
                        setHidden(true);
                        await hidePostAsAnimateur(post.id, reason).catch(() => setHidden(false));
                      }}
                    >
                      <Icon name="eyeOff" size={15} strokeWidth={2.2} />
                      {t(`animateur.hide.${reason}`)}
                    </button>
                  ))}
                </span>
              ) : null}
            </span>
          ) : null}
        </header>
        {hidden ? (
          <p className="mt-3 mb-0 rounded-md border border-dashed border-line px-3 py-2 text-[13px] text-muted">
            {t("animateur.hiddenLine")}
          </p>
        ) : null}

        <h3 className="m-0 mt-3.5 font-display text-[17.5px] leading-[1.3] font-bold">
          {post.title}
        </h3>
        {post.body_preview ? (
          <p className={cn("mt-1.5 mb-0 text-[14.5px] leading-[1.6]", styles.clamp)}>
            {post.body_preview}
          </p>
        ) : null}
        {post.shared_product ? <SharedProduct shared={post.shared_product} /> : null}
        {post.media.length > 0 && post.media[0].thumb_url ? (
          // A picture of the post, served by the API: next/image can't optimise it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={post.media[0].thumb_url}
            alt=""
            className="mt-3 max-h-[280px] w-full rounded-tile border border-line object-cover"
          />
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
