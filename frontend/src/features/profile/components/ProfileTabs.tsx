"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Icon, LoadMore, useCursorPagination } from "@/components/ui";
import { Link } from "@/i18n";
import { storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { myComments, myPosts, profileCommunities, profilePosts, profileReviews } from "../api";
import type { AnyTab, Eye } from "../data";
import { tabsFor } from "../rules";
import { MyCommentRow, MyPostRow } from "./OwnRows";
import { PostRow, stampCls } from "./PostRow";

type Row = Record<string, unknown>;
type Page = { items: readonly Row[]; next_cursor?: string | null };
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Row) : {});

/** One page of a tab's list (`next_cursor` back as `cursor`: "Voir plus"). */
function loadTab(tab: AnyTab, nickname: string, cursor: string | null, signal: AbortSignal) {
  const load =
    tab === "posts"
      ? profilePosts(nickname, signal, cursor)
      : tab === "reviews"
        ? profileReviews(nickname, signal, cursor)
        : tab === "communities"
          ? profileCommunities(nickname, signal, cursor)
          : tab === "myPosts"
            ? myPosts(signal, cursor)
            : myComments(signal, cursor);
  return load as Promise<unknown> as Promise<Page>;
}

/**
 * Publications · Avis · Communautés (public: what she wrote, her reviews of verified purchases)
 * and, on her own profile through her own eyes, "Mes publications" and "Mes commentaires" with
 * what a moderator did to them: the tab bar across the page, then the list with the profile's
 * side next to it (drawing "sp-tabs" + "sp-two"). Every list goes on with "Voir plus".
 */
export function ProfileTabs({
  nickname,
  counts,
  side,
  isMe = false,
  eye = "public",
}: {
  nickname: string;
  counts: { posts?: number; reviews?: number; communities?: number };
  side?: React.ReactNode;
  isMe?: boolean;
  eye?: Eye;
}) {
  const t = useTranslations("profile");
  const tabs = tabsFor(isMe, eye);
  const [picked, setPicked] = useState<AnyTab>("posts");
  const tab = tabs.includes(picked) ? picked : "posts";
  const list = useCursorPagination<Row>(
    (cursor, signal) => loadTab(tab, nickname, cursor, signal),
    { key: `${nickname}:${tab}` },
  );
  // nothing while the first page loads; a list that failed reads as empty, as before
  const rows = list.status === "ready" ? list.items : list.status === "error" ? [] : null;

  return (
    <div className="min-w-0">
      <div className="flex items-end overflow-x-auto border-b border-line pt-2">
        <div role="tablist" aria-label={t("tabsAria")} className="flex items-end gap-0.5">
          {tabs.map((k) => {
            const n = k === "posts" || k === "reviews" || k === "communities" ? counts[k] : null;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setPicked(k)}
                className={cn(
                  "relative inline-flex h-[46px] items-center gap-[7px] border-0 bg-transparent px-[13px] font-display text-[15.5px] font-bold whitespace-nowrap hover:text-text motion-safe:transition-colors",
                  tab === k ? "text-text" : "text-muted",
                )}
                data-testid={`profile-tab-${k}`}
              >
                {k === "myPosts" || k === "myComments" ? (
                  <Icon name="eyeOff" size={12} aria-label={t("own.onlyYou")} />
                ) : null}
                {t(`tabs.${k}`)}
                {n != null ? (
                  <span className="inline-flex h-[18px] items-center rounded-pill bg-panel2 px-1.5 font-mono text-[10.5px] font-semibold text-muted">
                    {n}
                  </span>
                ) : null}
                {tab === k ? (
                  <span
                    aria-hidden
                    className="absolute inset-x-2.5 -bottom-px h-[3px] rounded-t-bar bg-(--st)"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_312px] items-start gap-[26px] max-[1180px]:grid-cols-1">
        <section className="min-w-0" data-testid="profile-tabs">
          {tab === "myPosts" || tab === "myComments" ? (
            <p className="m-0 mt-3.5 flex items-center gap-2 rounded-xl border border-line bg-input px-3.5 py-[11px] text-[13px] text-muted">
              <Icon name="eyeOff" size={13} />
              {t(`own.note.${tab}`)}
            </p>
          ) : null}
          {rows === null ? null : rows.length === 0 ? (
            <p className="m-0 mt-3.5 rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-muted">
              {t(`empty.${tab}`)}
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3.5 p-0 pt-3.5">
              {tab === "reviews" ? (
                <li className="flex items-center gap-2.5 rounded-xl border border-line bg-input px-3.5 py-[11px] max-[560px]:flex-wrap">
                  <span className={cn(stampCls, "text-green")}>{t("reviewsIntroK")}</span>
                  <span className="text-[13px] text-muted">{t("reviewsIntro")}</span>
                </li>
              ) : null}
              {rows.map((r, i) => (
                <li key={str(r.id) || i}>
                  {tab === "posts" ? (
                    <PostRow r={r} />
                  ) : tab === "reviews" ? (
                    <ReviewRow r={r} />
                  ) : tab === "communities" ? (
                    <CommunityRow r={r} />
                  ) : tab === "myPosts" ? (
                    <MyPostRow r={r} />
                  ) : (
                    <MyCommentRow r={r} />
                  )}
                </li>
              ))}
            </ul>
          )}
          <LoadMore
            pagination={list}
            label={t("more")}
            loadingLabel={t("loading")}
            errorLabel={t("moreFailed")}
            retryLabel={t("retry")}
            className="mt-3.5"
            data-testid="profile-more"
          />
        </section>
        {side ? <div className="mt-[26px] min-w-0 max-[1180px]:mt-0">{side}</div> : null}
      </div>
    </div>
  );
}

function ReviewRow({ r }: { r: Row }) {
  const t = useTranslations("profile");
  const store = obj(r.store);
  const stars = num(r.stars) || num(r.overall);
  const asPictured = r.as_pictured;
  const reply = str(r.store_reply) || str(obj(r.reply).text);
  const product = str(r.product_name) || str(obj(r.product).name);
  const useful = num(r.useful_count);
  const text = str(r.text) || str(r.comment);
  return (
    <article className="rounded-xl border border-line bg-panel px-[18px] py-4">
      <div className="flex items-center gap-2.5">
        <span className="bg-avatar-bg grid size-[38px] shrink-0 place-items-center rounded-tile font-display text-[13px] font-bold text-avatar-text">
          {str(store.name).slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          {str(store.slug) ? (
            <Link
              href={storeHref(str(store.slug))}
              className="block truncate text-[14px] font-bold text-text no-underline"
            >
              {str(store.name)}
            </Link>
          ) : (
            <strong className="block truncate text-[14px]">{str(store.name)}</strong>
          )}
        </span>
        <span className={cn(stampCls, "text-green")}>{t("verifiedPurchase")}</span>
      </div>
      {stars || asPictured != null || product ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          {stars ? (
            <span className="flex gap-0.5 text-text" aria-label={t("stars", { n: stars })}>
              {[1, 2, 3, 4, 5].map((i) => (
                <Icon key={i} name="star" size={13} className={i <= stars ? "" : "opacity-25"} />
              ))}
            </span>
          ) : null}
          {asPictured != null ? (
            <span className={cn(chipCls, asPictured ? "text-green" : "text-warn-text")}>
              {t(asPictured ? "asPictured" : "notAsPictured")}
            </span>
          ) : null}
          {product ? <span className={cn(chipCls, "text-muted")}>{product}</span> : null}
        </div>
      ) : null}
      {text ? <p className="m-0 mt-2.5 text-[14.5px] leading-[1.6]">{text}</p> : null}
      {reply ? (
        <p className="m-0 mt-3 rounded-e-tile border-s-[3px] border-(--st) bg-input px-[13px] py-2.5 text-[13.5px] leading-[1.55]">
          <strong>{str(store.name)}</strong> <span className="text-muted">{t("storeReply")}</span>{" "}
          {reply}
        </p>
      ) : null}
      {useful ? (
        <p className="m-0 mt-2.5 font-mono text-[11.5px] text-faint">
          {t("reviewUseful", { n: useful })}
        </p>
      ) : null}
    </article>
  );
}

function CommunityRow({ r }: { r: Row }) {
  const t = useTranslations("profile");
  const mine = r.my_posts ?? r.posts;
  return (
    <div className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-3.5 rounded-xl border border-line bg-panel px-4 py-3.5 hover:border-line-hi motion-safe:transition-[border-color,transform] motion-safe:hover:-translate-y-px">
      <span className="grid size-[52px] place-items-center rounded-lg bg-panel2">
        <Icon name="users" size={22} />
      </span>
      <span className="min-w-0">
        <strong className="block truncate font-display text-[17px]">{str(r.name)}</strong>
        <span className="block truncate text-[12.5px] text-muted">
          {typeof mine === "number" ? t("communityPosts", { n: mine }) : str(r.description)}
        </span>
      </span>
      <span className="text-end">
        <strong className="block font-mono text-[13px]">
          {num(r.members) || num(r.member_count)}
        </strong>
        <span className="text-[11.5px] text-muted">{t("members")}</span>
      </span>
    </div>
  );
}

const chipCls =
  "inline-flex h-6 items-center rounded-full border border-line px-2.5 text-[12px] font-bold";
