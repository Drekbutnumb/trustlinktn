"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { postHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { profileCommunities, profilePosts, profileReviews } from "../api";
import { TABS, type Tab } from "../data";

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Row) : {});

/** Publications · Avis · Communautés (public: what she wrote, her reviews of verified purchases). */
export function ProfileTabs({
  nickname,
  counts,
}: {
  nickname: string;
  counts: { posts?: number; reviews?: number; communities?: number };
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
    <section className="min-w-0" data-testid="profile-tabs">
      <div
        role="tablist"
        aria-label={t("tabsAria")}
        className="mb-3 flex gap-5 border-b border-line"
      >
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
              "-mb-px border-0 border-b-2 bg-transparent px-0 pb-2.5 text-[14px] font-bold",
              tab === k ? "border-red text-text" : "border-transparent text-muted",
            )}
          >
            {t(`tabs.${k}`)}{" "}
            <span className="ms-1 rounded-full border border-line px-1.5 font-mono text-[10.5px]">
              {counts[k] ?? 0}
            </span>
          </button>
        ))}
      </div>
      {rows === null ? null : rows.length === 0 ? (
        <p className="m-0 rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-muted">
          {t(`empty.${tab}`)}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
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
  );
}

function PostRow({ r }: { r: Row }) {
  const t = useTranslations("profile");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const community = obj(r.community);
  const at = str(r.created_at);
  return (
    <Link
      href={postHref(str(r.id))}
      className="block rounded-xl border border-line bg-panel p-4 text-text no-underline hover:border-line-hi"
    >
      <p className="m-0 text-[12px] text-muted">
        {at ? format.relativeTime(new Date(at), now) : ""}
        {str(community.name) ? ` · ${t("inCommunity", { name: str(community.name) })}` : ""}
      </p>
      {str(r.title) ? <strong className="mt-1 block text-[15px]">{str(r.title)}</strong> : null}
      <p className="m-0 mt-1 line-clamp-3 text-[14px] leading-normal">
        {str(r.body) || str(r.text)}
      </p>
      <p className="m-0 mt-2.5 flex gap-3 text-[12.5px] font-bold text-muted">
        <span>{t("useful", { n: num(r.useful) || num(r.useful_count) })}</span>
        <span>{t("comments", { n: num(r.comments) || num(r.comment_count) })}</span>
      </p>
    </Link>
  );
}

function ReviewRow({ r }: { r: Row }) {
  const t = useTranslations("profile");
  const store = obj(r.store);
  const stars = num(r.stars) || num(r.overall);
  const asPictured = r.as_pictured;
  const reply = str(r.store_reply) || str(obj(r.reply).text);
  return (
    <article className="rounded-xl border border-line bg-panel p-4">
      <div className="flex items-center gap-2.5">
        <span className="bg-avatar-bg grid size-[38px] shrink-0 place-items-center rounded-tile font-display text-[13px] font-bold text-avatar-text">
          {str(store.name).slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          {str(store.slug) ? (
            <Link
              href={storeHref(str(store.slug))}
              className="block truncate font-bold text-text no-underline"
            >
              {str(store.name)}
            </Link>
          ) : (
            <strong className="block truncate">{str(store.name)}</strong>
          )}
          <span className="block truncate text-[12px] text-muted">
            {str(r.product_name) || str(obj(r.product).name)}
          </span>
        </span>
        <span className="inline-flex h-6 items-center rounded-sm border border-green px-2 font-mono text-[10px] font-bold tracking-[0.08em] text-green uppercase">
          {t("verifiedPurchase")}
        </span>
      </div>
      {stars ? (
        <div className="mt-2 flex gap-0.5 text-warn-text" aria-label={t("stars", { n: stars })}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Icon key={i} name="star" size={13} className={i <= stars ? "" : "opacity-25"} />
          ))}
        </div>
      ) : null}
      {asPictured != null ? (
        <p
          className={cn(
            "m-0 mt-1.5 text-[12.5px] font-bold",
            asPictured ? "text-green" : "text-warn-text",
          )}
        >
          {t(asPictured ? "asPictured" : "notAsPictured")}
        </p>
      ) : null}
      {str(r.text) || str(r.comment) ? (
        <p className="m-0 mt-1.5 text-[14px] leading-normal">{str(r.text) || str(r.comment)}</p>
      ) : null}
      {reply ? (
        <p className="m-0 mt-2 border-s-2 border-line-hi ps-3 text-[13px] text-muted">
          <strong className="text-text">{t("storeReply")}</strong> {reply}
        </p>
      ) : null}
    </article>
  );
}

function CommunityRow({ r }: { r: Row }) {
  const t = useTranslations("profile");
  return (
    <div className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-3.5 rounded-xl border border-line bg-panel px-4 py-3.5">
      <span className="grid size-[52px] place-items-center rounded-lg bg-panel2">
        <Icon name="users" size={22} />
      </span>
      <span className="min-w-0">
        <strong className="block truncate text-[15px]">{str(r.name)}</strong>
        <span className="block truncate text-[12.5px] text-muted">
          {t("communityPosts", { n: num(r.posts) || num(r.my_posts) })}
        </span>
      </span>
      <span className="text-end">
        <strong className="block font-mono text-[14px]">
          {num(r.members) || num(r.member_count)}
        </strong>
        <span className="text-[11px] text-muted">{t("members")}</span>
      </span>
    </div>
  );
}
