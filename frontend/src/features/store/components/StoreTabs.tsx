"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { SharedProduct } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { dashboardHref, disputeHref, postHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  storeDisputes,
  storePosts,
  recordStoreViews,
  storeProducts,
  storeReviews,
  type StorePage,
  type StoreProducts,
  markUseful,
} from "../api";
import { REVIEW_FILTERS, REVIEW_SORTS, SORTS, type Sort, type Tab } from "../data";
import { label, outOfTen } from "../rules";
import { ProductCard } from "./ProductCard";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const list = (v: unknown) => (Array.isArray(v) ? (v as Any[]) : []);

/** The store's tabs after "Vitrine". */
export function StoreTabs({
  tab,
  page,
  q,
  owner = false,
}: {
  tab: Exclude<Tab, "showcase">;
  page: StorePage;
  q: string;
  /** The store's owner sees "Ajouter un produit" and "Publier depuis votre page". */
  owner?: boolean;
}) {
  const p = page as unknown as Any;
  if (tab === "products") return <Products slug={str(p.slug)} q={q} owner={owner} />;
  if (tab === "posts") return <Posts profileId={str(p.profile_id)} owner={owner} />;
  if (tab === "buyers") return <Buyers slug={str(p.slug)} />;
  if (tab === "disputes") return <Disputes slug={str(p.slug)} />;
  return <Infos page={p} />;
}

function Products({ slug, q, owner }: { slug: string; q: string; owner: boolean }) {
  const t = useTranslations("store.products");
  const locale = useLocale();
  const format = useFormatter();
  const [sort, setSort] = useState<Sort>("new");
  const [category, setCategory] = useState<string | null>(null);
  const [data, setData] = useState<StoreProducts | null>(null);
  useEffect(() => {
    const c = new AbortController();
    const timer = window.setTimeout(
      () =>
        storeProducts(slug, { q, category, sort, group: "month" }, c.signal).then(
          (d) => {
            setData(d);
            recordStoreViews(idsOf(d));
          },
          () => undefined,
        ),
      q ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [slug, q, category, sort]);
  const d = (data ?? {}) as Any;
  const items = list(d.items);
  const groups = list(d.groups);
  const cats = list(d.categories);
  const names = Object.fromEntries(cats.map((c) => [str(c.code), c.name]));
  return (
    <div data-testid="store-products">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={!category}
          onClick={() => setCategory(null)}
          className={chip(!category)}
        >
          {t("allCategories")}
        </button>
        {cats.map((c) => (
          <button
            key={str(c.code)}
            type="button"
            aria-pressed={category === str(c.code)}
            onClick={() => setCategory(str(c.code))}
            className={chip(category === str(c.code))}
          >
            {label(c.name, locale)}{" "}
            <span className="font-mono text-[10.5px] opacity-70">{num(c.count)}</span>
          </button>
        ))}
        <span className="flex-1" />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          aria-label={t("sortAria")}
          className="h-9 rounded-md border border-line bg-input px-2 text-[13px] text-text"
        >
          {SORTS.map((s) => (
            <option key={s} value={s}>
              {t(`sorts.${s}`)}
            </option>
          ))}
        </select>
      </div>
      {data && items.length === 0 && !owner ? (
        <p className="m-0 rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-muted">
          {t(q ? "noMatch" : "none")}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-3 max-[700px]:grid-cols-2">
          {owner ? (
            // drawing store-desktop, owner view: the first tile adds a product
            <Link
              href={`${dashboardHref("products")}?product=new`}
              className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-hi p-4 text-center text-[14px] font-bold text-text no-underline hover:bg-panel2"
              data-testid="store-add-product"
            >
              <span className="grid size-[46px] place-items-center rounded-strip bg-panel2">
                <Icon name="plus" size={20} strokeWidth={2.4} />
              </span>
              {t("add")}
              <span className="max-w-[170px] text-[12px] font-medium text-muted">
                {t("addSub")}
              </span>
            </Link>
          ) : null}
          {items.map((it) => (
            <ProductCard names={names} key={str(it.id)} p={it} />
          ))}
        </div>
      )}
      {sort === "new" && groups.length > 1 ? (
        <p
          className="m-0 mt-3 flex flex-wrap gap-3 font-mono text-[11.5px] text-muted"
          aria-label={t("timeline")}
        >
          {groups.map((g) => (
            <span key={str(g.month)}>
              {format.dateTime(new Date(`${str(g.month)}-15T12:00:00`), {
                month: "short",
                year: "numeric",
              })}{" "}
              · {num(g.count)}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}

function Posts({ profileId, owner }: { profileId: string; owner: boolean }) {
  const t = useTranslations("store.posts");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const [rows, setRows] = useState<Any[] | null>(null);
  useEffect(() => {
    const c = new AbortController();
    storePosts(profileId, c.signal).then(
      (r) => setRows(list((r as Any).items ?? r)),
      () => setRows([]),
    );
    return () => c.abort();
  }, [profileId]);
  const write = owner ? (
    <Link
      href={`${ROUTES.home}?feed=community`}
      className="mb-3 flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-muted no-underline hover:border-line-hi"
      data-testid="store-write-post"
    >
      <Icon name="pencil" size={16} />
      <span className="flex-1">{t("write")}</span>
      <strong className="text-text">{t("writeGo")} ›</strong>
    </Link>
  ) : null;
  if (rows && !rows.length)
    return (
      <>
        {write}
        <Empty text={t("none")} />
      </>
    );
  return (
    <>
      {write}
      <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid="store-posts">
        {(rows ?? []).map((p) => (
          <li key={str(p.id)}>
            <Link
              href={postHref(str(p.id))}
              className="block rounded-xl border border-line bg-panel p-4 text-text no-underline hover:border-line-hi"
            >
              <p className="m-0 text-[12px] text-muted">
                {str(p.created_at) ? format.relativeTime(new Date(str(p.created_at)), now) : ""}
                {str(obj(p.community).name) ? ` · ${str(obj(p.community).name)}` : ""}
              </p>
              <p className="m-0 mt-1 line-clamp-3 text-[14px] leading-normal">
                {str(p.title) || str(p.body)}
              </p>
              {p.owner_stats ? (
                <p className="m-0 mt-2 font-mono text-[11.5px] text-muted">
                  {t("stats", {
                    views: num(obj(p.owner_stats).views),
                    reactions: num(obj(p.owner_stats).reactions),
                    comments: num(obj(p.owner_stats).comments),
                  })}
                </p>
              ) : null}
            </Link>
            {p.shared_product ? (
              <SharedProduct
                shared={p.shared_product as Parameters<typeof SharedProduct>[0]["shared"]}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

function Buyers({ slug }: { slug: string }) {
  const t = useTranslations("store.buyers");
  const [data, setData] = useState<Any | null>(null);
  const [filter, setFilter] = useState<(typeof REVIEW_FILTERS)[number]>("all");
  const [sort, setSort] = useState<(typeof REVIEW_SORTS)[number]>("newest");
  useEffect(() => {
    const c = new AbortController();
    storeReviews(slug, c.signal, { filter, sort }).then(
      (r) => setData(r as Any),
      () => setData({}),
    );
    return () => c.abort();
  }, [slug, filter, sort]);
  const counts = obj(obj(data?.summary).counts);
  const summary = obj(data?.summary);
  const pictured = obj(summary.as_pictured);
  const went = obj(summary.how_it_went);
  const ten = outOfTen(num(pictured.yes), num(pictured.answered));
  const items = list(data?.items);
  return (
    <div className="flex flex-col gap-4" data-testid="store-buyers">
      <div className="grid grid-cols-2 gap-3 max-[560px]:grid-cols-1">
        <div className="rounded-xl border border-line bg-panel p-4">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("asPictured")}
          </p>
          <strong className="mt-1 block font-display text-[26px]">
            {ten == null ? "—" : t("outOf10", { n: ten })}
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
          onChange={(e) => setSort(e.target.value as (typeof REVIEW_SORTS)[number])}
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
      {data && !items.length ? <Empty text={t("none")} /> : null}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((r) => (
          <li key={str(r.id)} className="rounded-xl border border-line bg-panel p-4">
            <div className="flex items-center gap-2">
              <strong className="text-[14px]">@{str(obj(r.author).nickname)}</strong>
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
                  <Icon
                    key={i}
                    name="star"
                    size={12}
                    className={i <= num(r.stars) ? "" : "opacity-25"}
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
        ))}
      </ul>
    </div>
  );
}

function Disputes({ slug }: { slug: string }) {
  const t = useTranslations("store.disputes");
  const tiers = useTranslations("tiers");
  const [rows, setRows] = useState<Any[] | null>(null);
  useEffect(() => {
    const c = new AbortController();
    storeDisputes(slug, c.signal).then(
      (r) => setRows(list((r as Any).items)),
      () => setRows([]),
    );
    return () => c.abort();
  }, [slug]);
  if (rows && !rows.length) return <Empty text={t("none")} />;
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid="store-disputes">
      {(rows ?? []).map((d) => {
        const state = str(d.state) || str(d.public_state);
        return (
          <li key={str(d.case_number) || str(d.id)}>
            <Link
              href={disputeHref(str(d.case_number) || str(d.id))}
              className="block rounded-xl border border-line bg-panel p-4 text-text no-underline hover:border-line-hi"
            >
              <p className="m-0 font-mono text-[11px] text-muted">
                {str(d.case_number)}
                {state && tiers.has(`${state}.label` as never)
                  ? ` · ${tiers(`${state}.label` as never)}`
                  : ""}
              </p>
              <strong className="mt-1 block text-[15px]">{str(d.title)}</strong>
              <p className="m-0 mt-1 line-clamp-2 text-[13.5px] text-muted">
                {str(d.story) || str(d.summary)}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Infos({ page }: { page: Any }) {
  const t = useTranslations("store.infos");
  const locale = useLocale();
  const faq = list(page.faq);
  const returns = obj(page.returns);
  const accounts = list(obj(page.verification).accounts);
  return (
    <div className="flex flex-col gap-4" data-testid="store-infos">
      {str(page.description) ? (
        <Box k={t("about")}>
          <p className="m-0 text-[14px] leading-relaxed whitespace-pre-line">
            {str(page.description)}
          </p>
        </Box>
      ) : null}
      <Box k={t("verification")}>
        <ul className="m-0 list-none p-0 text-[13.5px]">
          {accounts.map((a) => (
            <li
              key={str(a.url)}
              className="flex items-center gap-2 border-t border-line2 py-1.5 first:border-t-0"
            >
              <Icon name="check" size={13} className="text-green" />
              <a href={str(a.url)} target="_blank" rel="noreferrer" className="font-bold text-text">
                {str(a.handle) || str(a.url)}
              </a>
            </li>
          ))}
          {obj(page.verification).kind === "native" ? (
            <li className="flex items-center gap-2 py-1.5">
              <Icon name="check" size={13} className="text-green" />
              {t("nativeProof")}
            </li>
          ) : null}
        </ul>
      </Box>
      {label(returns.name, locale) || label(returns.text, locale) ? (
        <Box k={t("returns")}>
          <strong className="block text-[14px]">{label(returns.name, locale)}</strong>
          {label(returns.text, locale) ? (
            <p className="m-0 mt-1 text-[13.5px] text-muted">{label(returns.text, locale)}</p>
          ) : null}
        </Box>
      ) : null}
      {faq.length ? (
        <Box k={t("faq")}>
          {faq.map((f, i) => (
            <details key={i} className="border-t border-line2 py-2 first:border-t-0">
              <summary className="cursor-pointer text-[13.5px] font-bold">{str(f.q)}</summary>
              <p className="m-0 mt-1 text-[13.5px] text-muted">{str(f.a)}</p>
            </details>
          ))}
        </Box>
      ) : null}
    </div>
  );
}

function Box({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-panel p-4">
      <p className="m-0 mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">{k}</p>
      {children}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="m-0 rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-muted">
      {text}
    </p>
  );
}

function chip(on: boolean) {
  return cn(
    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
    on ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
  );
}

/** The product ids a products answer shows (flat list or month groups). */
function idsOf(d: unknown): string[] {
  const o = (d ?? {}) as { items?: unknown[]; groups?: { items?: unknown[] }[] };
  const items = [...(o.items ?? []), ...(o.groups ?? []).flatMap((g) => g.items ?? [])];
  return items
    .map((x) => (x as { id?: unknown }).id)
    .filter((id): id is string => typeof id === "string");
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
