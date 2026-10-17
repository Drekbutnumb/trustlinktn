"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { profileHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { chip, Empty, list, More, num, obj, str, type Any } from "./parts";
import { markUseful, storeReviews, type ReviewFilter, type ReviewSort } from "../../api";
import { REVIEW_FILTERS, REVIEW_SORTS } from "../../data";
import { usePages, type ListPage } from "../../hooks";
import { outOfTen, rawCounts } from "../../rules";

type ReviewsPage = ListPage<Any> & { summary?: Any };

/**
 * "Acheteurs": reviews of verified purchases only, with "comme sur la photo" and how it went on
 * top, the filters and sorts of the drawing, a page at a time. A reviewer's nickname opens her
 * public profile (people are reached by their nickname only, never listed elsewhere).
 */
export function BuyersTab({ slug }: { slug: string }) {
  const t = useTranslations("store.buyers");
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [sort, setSort] = useState<ReviewSort>("newest");
  const pages = usePages<Any, ReviewsPage>(
    (cursor, signal) =>
      storeReviews(slug, signal, {
        filter,
        sort,
        cursor: cursor ?? undefined,
      }) as unknown as Promise<ReviewsPage>,
    JSON.stringify([slug, filter, sort]),
  );
  const data = pages.first;
  const summary = obj(data?.summary);
  const counts = obj(summary.counts);
  const pictured = obj(summary.as_pictured);
  const went = obj(summary.how_it_went);
  const minAnswers = num(pictured.min_answers) || 1;
  const ten = outOfTen(num(pictured.yes), num(pictured.answered), minAnswers);
  const raw = rawCounts(num(pictured.yes), num(pictured.answered), minAnswers);
  const items = pages.items;
  return (
    <div className="flex flex-col gap-4" data-testid="store-buyers">
      <div className="grid grid-cols-2 gap-3 max-[560px]:grid-cols-1">
        <div className="rounded-xl border border-line bg-panel p-4">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("asPictured")}
          </p>
          <strong className="mt-1 block font-display text-[26px]">
            {raw ? t("rawOf", raw) : ten == null ? "—" : t("outOf10", { n: ten })}
          </strong>
          <span className="text-[12px] text-muted">
            {t("answered", { n: num(pictured.answered) })}
          </span>
        </div>
        <div className="rounded-xl border border-line bg-panel p-4">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("howItWent")}
          </p>
          <strong className="mt-1 block font-display text-[26px]">
            {t("goodOf", { good: num(went.good), total: num(went.good) + num(went.problem) })}
          </strong>
          <span className="text-[12px] text-muted">{t("howItWentSub")}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2" data-testid="review-filters">
        {REVIEW_FILTERS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={chip(filter === k)}
          >
            {t(`filters.${k}`)}{" "}
            <span className="font-mono text-[10.5px] opacity-70">{num(counts[k])}</span>
          </button>
        ))}
        <span className="flex-1" />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as ReviewSort)}
          aria-label={t("sortAria")}
          className="h-9 rounded-md border border-line bg-input px-2 text-[13px] text-text"
        >
          {REVIEW_SORTS.map((k) => (
            <option key={k} value={k}>
              {t(`sorts.${k}`)}
            </option>
          ))}
        </select>
      </div>
      {(data || pages.failed) && !items.length ? <Empty text={t("none")} /> : null}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((r) => {
          const nickname = str(obj(r.author).nickname);
          return (
            <li key={str(r.id)} className="rounded-xl border border-line bg-panel p-4">
              <div className="flex items-center gap-2">
                {nickname ? (
                  <Link
                    href={profileHref(nickname)}
                    className="text-[14px] font-bold text-text no-underline hover:underline"
                    data-testid="review-author"
                  >
                    @{nickname}
                  </Link>
                ) : (
                  <strong className="text-[14px]">—</strong>
                )}
                {str(obj(r.product).name) ? (
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">
                    · {str(obj(r.product).name)}
                  </span>
                ) : (
                  <span className="flex-1" />
                )}
                <span className="rounded-sm border border-green px-1.5 font-mono text-[10px] font-bold tracking-[0.08em] text-green uppercase">
                  {t("verifiedPurchase")}
                </span>
              </div>
              {num(r.stars) ? (
                <div
                  className="mt-1.5 flex gap-0.5 text-warn-text"
                  aria-label={t("stars", { n: num(r.stars) })}
                >
                  {[1, 2, 3, 4, 5].map((i) => (
                    // filled for the rating, an outline for the rest (as in the facts record)
                    <Icon
                      key={i}
                      name="star"
                      size={12}
                      strokeWidth={1.4}
                      fill={i <= num(r.stars) ? "currentColor" : "none"}
                      className={i <= num(r.stars) ? "" : "opacity-40"}
                    />
                  ))}
                </div>
              ) : null}
              {r.shape === "review" && typeof r.as_described === "boolean" ? (
                <span
                  className={cn(
                    "mt-1.5 inline-flex h-6 items-center rounded-xs border px-2 text-[11.5px] font-bold",
                    r.as_described
                      ? "border-ok-line text-green"
                      : "border-warn-text/50 text-warn-text",
                  )}
                >
                  {r.as_described ? t("asDescribed.yes") : t("asDescribed.no")}
                </span>
              ) : null}
              {str(r.text) ? (
                <p className="m-0 mt-1.5 text-[14px] leading-normal">{str(r.text)}</p>
              ) : null}
              {list(r.photos).length ? (
                <div className="mt-2 flex gap-2">
                  {list(r.photos).map((ph) => (
                    // checked by a moderator before it shows (presigned storage URL)
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={str(ph.url)}
                      src={str(ph.url)}
                      alt=""
                      className="size-20 rounded-md border border-line object-cover"
                    />
                  ))}
                </div>
              ) : null}
              <Useful id={str(r.id)} count={num(r.useful_count)} mine={r.viewer_useful === true} />
              {str(r.store_reply) || str(obj(r.store_reply).text) ? (
                <p className="m-0 mt-2 border-s-2 border-line-hi ps-3 text-[13px] text-muted">
                  <strong className="text-text">{t("storeReply")}</strong>{" "}
                  {str(r.store_reply) || str(obj(r.store_reply).text)}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <More pagination={pages.pagination} testId="store-reviews-more" />
    </div>
  );
}

/** "Utile" (drawing store-desktop, Avis): one vote per reader, never on tiers or facts. */
function Useful({ id, count, mine }: { id: string; count: number; mine: boolean }) {
  const t = useTranslations("store.buyers");
  const [on, setOn] = useState(mine);
  const n = count + (on ? 1 : 0) - (mine ? 1 : 0);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        setOn(!on);
        void markUseful(id, !on).catch(() => setOn(on));
      }}
      className={cn(
        "mt-2 inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-bold",
        on ? "border-text text-text" : "border-line text-muted",
      )}
      data-testid="review-useful"
    >
      {t("useful", { n })}
    </button>
  );
}
