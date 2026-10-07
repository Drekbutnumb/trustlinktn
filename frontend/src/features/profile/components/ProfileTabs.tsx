"use client";

import { ThumbsUp } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { SharedProduct } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import type { components } from "@/lib/api";
import { postHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { profileCommunities, profilePosts, profileReviews } from "../api";
import { TABS, type Tab } from "../data";
import styles from "./Profile.module.css";

type Row = Record<string, unknown>;
type Shared = components["schemas"]["SharedProductOut"];
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Row) : {});

/**
 * Publications · Avis · Communautés (public: what she wrote, her reviews of verified purchases):
 * the tab bar across the page, then the list with the profile's side next to it (drawing
 * "sp-tabs" + "sp-two").
 */
export function ProfileTabs({
  nickname,
  counts,
  side,
}: {
  nickname: string;
  counts: { posts?: number; reviews?: number; communities?: number };
  side?: React.ReactNode;
}) {
  const t = useTranslations("profile");
  const [tab, setTab] = useState<Tab>("posts");
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    const c = new AbortController();
    const load =
      tab === "posts" ? profilePosts : tab === "reviews" ? profileReviews : profileCommunities;
    load(nickname, c.signal).then(
      (r) => setRows(((r as { items?: Row[] }).items ?? []) as Row[]),
      () => setRows([]),
    );
    return () => c.abort();
  }, [nickname, tab]);

  return (
    <div className="min-w-0">
      <div className="flex items-end border-b border-line pt-2">
        <div role="tablist" aria-label={t("tabsAria")} className="flex items-end gap-0.5">
          {TABS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => {
                setRows(null);
                setTab(k);
              }}
              className={cn(
                "relative inline-flex h-[46px] items-center gap-[7px] border-0 bg-transparent px-[13px] font-display text-[15.5px] font-bold hover:text-text motion-safe:transition-colors",
                tab === k ? "text-text" : "text-muted",
              )}
            >
              {t(`tabs.${k}`)}
              <span className="inline-flex h-[18px] items-center rounded-pill bg-panel2 px-1.5 font-mono text-[10.5px] font-semibold text-muted">
                {counts[k] ?? 0}
              </span>
              {tab === k ? (
                <span
                  aria-hidden
                  className="absolute inset-x-2.5 -bottom-px h-[3px] rounded-t-bar bg-(--st)"
                />
              ) : null}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_312px] items-start gap-[26px] max-[1180px]:grid-cols-1">
        <section className="min-w-0" data-testid="profile-tabs">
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
                  ) : (
                    <CommunityRow r={r} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        {side ? <div className="mt-[26px] min-w-0 max-[1180px]:mt-0">{side}</div> : null}
      </div>
    </div>
  );
}

function PostRow({ r }: { r: Row }) {
  const t = useTranslations("profile");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const community = obj(r.community);
  const author = obj(r.author);
  const counts = obj(r.counts);
  const at = str(r.created_at);
  const name = str(author.display_name);
  const href = postHref(str(r.id));
  const body = str(r.body_preview) || str(r.body) || str(r.text);
  const shared = r.shared_product as Shared | null | undefined;
  const useful = num(counts.helpful) || num(r.useful) || num(r.useful_count);
  const comments = num(counts.comments) || num(r.comments) || num(r.comment_count);
  return (
    <article className="relative rounded-xl border border-line bg-panel px-[18px] py-4">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className={styles.avSm}>
          {(name || "?").slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          {name ? <div className="text-[14px] font-bold">@{name}</div> : null}
          <div className="text-[12px] text-muted">
            {at ? format.relativeTime(new Date(at), now) : ""}
            {str(community.name) ? (
              <>
                {" · "}
                {t.rich("inCommunity", {
                  name: str(community.name),
                  b: (c) => <strong className="text-text">{c}</strong>,
                })}
              </>
            ) : null}
          </div>
        </div>
      </div>
      <Link href={href} className="mt-3 block text-text no-underline hover:underline">
        {str(r.title) ? <strong className="block text-[15px]">{str(r.title)}</strong> : null}
        {body ? <p className="m-0 mt-1 line-clamp-3 text-[15px] leading-[1.6]">{body}</p> : null}
      </Link>
      {shared ? <SharedProduct shared={shared} /> : null}
      <div className="mt-3 flex items-center gap-1.5">
        <span className={toolCls}>
          <ThumbsUp size={12} strokeWidth={2.2} aria-hidden />
          {t("useful", { n: useful })}
        </span>
        <Link href={href} className={cn(toolCls, "no-underline hover:text-text")}>
          <Icon name="chat" size={12} strokeWidth={2.2} />
          {t("comments", { n: comments })}
        </Link>
      </div>
    </article>
  );
}

const toolCls =
  "inline-flex h-[30px] items-center gap-[5px] rounded-pill border border-line bg-transparent px-[9px] text-[12px] font-bold whitespace-nowrap text-muted";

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

const stampCls =
  "inline-flex h-[22px] shrink-0 items-center rounded-xs border-[1.5px] border-current px-2 font-mono text-[9.5px] font-bold tracking-[0.09em] whitespace-nowrap uppercase";

const chipCls =
  "inline-flex h-6 items-center rounded-full border border-line px-2.5 text-[12px] font-bold";
