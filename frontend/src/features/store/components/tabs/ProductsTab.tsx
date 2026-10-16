"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { dashboardHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { productAlerts, recordStoreViews, storeProducts, type StorePage } from "../../api";
import {
  CARD_SIZES,
  PRICE_BANDS,
  PRODUCT_VIEWS,
  PRODUCTS_PAGE,
  SIZE_KEY,
  SORTS,
  VIEW_KEY,
  type CardSize,
  type Layout,
  type ProductView,
  type Sort,
} from "../../data";
import { useDeviceChoice, usePages, type ListPage } from "../../hooks";
import { bandQuery, byMonth, choiceOf, label } from "../../rules";
import { ProductCard } from "../ProductCard";
import { chip, Empty, list, More, num, SEG, segButton, str, TOOL, type Any } from "./parts";

type ProductsPage = ListPage<Any> & { groups?: Any[] | null; categories?: Any[] };
const VIEW_KEYS = PRODUCT_VIEWS.map((v) => v.key);

/**
 * "Produits" (drawing store-desktop): search inside the store, categories, "En stock", the neutral
 * sorts, and four ways to show them, the reader's choice kept on this device: Grille (two sizes of
 * cards), Fil (by the month they went online), Liste, Lookbook. The "Catalogue" layout puts the
 * categories and the price bands in a rail. "Voir plus" goes on; the month line stays under the
 * newest first. Its owner sees "Ajouter un produit" and, under each card, who waits for it,
 * "Modifier" and "Publier".
 */
export function ProductsTab({
  page,
  q,
  onClearQ,
  owner,
  layout,
}: {
  page: StorePage;
  q: string;
  onClearQ: () => void;
  owner: boolean;
  layout: Layout;
}) {
  const t = useTranslations("store.products");
  const tv = useTranslations("store.view");
  const locale = useLocale();
  const format = useFormatter();
  const slug = str((page as unknown as Any).slug);
  const [sort, setSort] = useState<Sort>("new");
  const [category, setCategory] = useState<string | null>(null);
  const [inStock, setInStock] = useState(false);
  const [band, setBand] = useState<string | null>(null);
  const [view, setView] = useDeviceChoice<ProductView>(VIEW_KEY, (s) =>
    choiceOf(s, VIEW_KEYS, "grid"),
  );
  const [size, setSize] = useDeviceChoice<CardSize>(SIZE_KEY, (s) =>
    choiceOf(s, CARD_SIZES, "large"),
  );
  const rail = layout === "catalogue";
  // "Fil" is the products by the month they went online: newest first, always
  const order: Sort = view === "time" ? "new" : sort;
  const pages = usePages<Any, ProductsPage>(
    (cursor, signal) =>
      storeProducts(
        slug,
        {
          q,
          category,
          sort: order,
          group: "month",
          in_stock: inStock,
          ...bandQuery(band),
          cursor,
          limit: PRODUCTS_PAGE,
        },
        signal,
      ) as unknown as Promise<ProductsPage>,
    JSON.stringify([slug, q, category, order, inStock, band]),
    { delay: q ? 250 : 0, onPage: (d) => recordStoreViews(idsOf(d)) },
  );
  const first = pages.first;
  const items = pages.items;
  const groups = list(first?.groups);
  const cats = list(first?.categories);
  const names = Object.fromEntries(cats.map((c) => [str(c.code), c.name]));
  const filtered = !!(q || category || inStock || band);
  const reset = () => {
    setCategory(null);
    setInStock(false);
    setBand(null);
    onClearQ();
  };
  const tools = owner ? (it: Any) => <OwnerTools product={it} /> : undefined;
  const addTile = owner ? <AddTile /> : null;
  const monthName = (m: string) =>
    /^\d{4}-\d{2}$/.test(m)
      ? format.dateTime(new Date(`${m}-15T12:00:00`), { month: "long", year: "numeric" })
      : tv("undated");

  const body =
    first && items.length === 0 && !owner ? (
      <Empty text={t(filtered ? "noMatch" : "none")}>
        {filtered ? (
          <button
            type="button"
            onClick={reset}
            className="ms-1.5 border-0 bg-transparent p-0 text-[13.5px] font-bold text-text underline underline-offset-2"
          >
            {tv("showAll")}
          </button>
        ) : null}
      </Empty>
    ) : view === "time" ? (
      <div className="flex flex-col gap-5" data-testid="store-products-time">
        {addTile ? <div className="max-w-[320px]">{addTile}</div> : null}
        {byMonth(items as { published_at?: string | null }[]).map((g) => {
          const n = num(groups.find((x) => str(x.month) === g.month)?.count) || g.items.length;
          return (
            <section key={g.month}>
              <div className="mb-2.5 flex items-center gap-2.5">
                <span className="font-mono text-[10.5px] font-semibold tracking-[0.12em] text-text uppercase">
                  {monthName(g.month)}
                </span>
                <span aria-hidden className="h-px flex-1 bg-line" />
                <span className="font-mono text-[11px] text-faint">{tv("count", { n })}</span>
              </div>
              <ol className="m-0 flex list-none flex-col gap-3 border-s-2 border-line ps-4">
                {(g.items as Any[]).map((it) => (
                  <li key={str(it.id)} className="relative">
                    <span
                      aria-hidden
                      className="absolute -start-[23px] top-4 size-3 rounded-full border-2 border-bg bg-(--st)"
                    />
                    <p className="m-0 mb-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                      {it.price_drop ? (
                        <span className="font-mono text-[10.5px] font-bold tracking-[0.1em] text-warn-text uppercase">
                          {tv("priceDrop")}
                        </span>
                      ) : it.sold_out ? (
                        <span className="font-mono text-[10.5px] font-bold tracking-[0.1em] text-faint uppercase">
                          {tv("soldOut")}
                        </span>
                      ) : (
                        <span className="font-mono text-[10.5px] font-bold tracking-[0.1em] text-(--st-ink) uppercase">
                          {tv("online")}
                        </span>
                      )}
                      {str(it.published_at)
                        ? format.dateTime(new Date(str(it.published_at)), { dateStyle: "medium" })
                        : null}
                    </p>
                    <ProductCard names={names} p={it} size="wide" actions={tools?.(it)} />
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
    ) : view === "list" ? (
      <div className="flex flex-col gap-2" data-testid="store-products-list">
        {addTile}
        {items.map((it) => (
          <ProductCard names={names} key={str(it.id)} p={it} size="row" actions={tools?.(it)} />
        ))}
      </div>
    ) : (
      <div
        className={cn(
          "grid gap-3",
          view === "look"
            ? size === "small"
              ? "grid-cols-3 max-[700px]:grid-cols-2"
              : "grid-cols-2 max-[560px]:grid-cols-1"
            : size === "small"
              ? rail
                ? "grid-cols-4 max-[1180px]:grid-cols-3 max-[700px]:grid-cols-2"
                : "grid-cols-4 max-[900px]:grid-cols-3 max-[700px]:grid-cols-2"
              : "grid-cols-3 max-[700px]:grid-cols-2",
        )}
        data-testid={view === "look" ? "store-products-look" : "store-products-grid"}
      >
        {addTile}
        {items.map((it) => (
          <ProductCard
            names={names}
            key={str(it.id)}
            p={it}
            size={view === "look" ? "lg" : "md"}
            actions={tools?.(it)}
          />
        ))}
      </div>
    );

  return (
    <div data-testid="store-products">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {q ? (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-hi bg-panel2 ps-3 pe-1 text-[12.5px] font-bold">
            <Icon name="search" size={12} />« {q} »
            <button
              type="button"
              onClick={onClearQ}
              aria-label={tv("clearQ")}
              className="grid size-6 place-items-center rounded-full border-0 bg-transparent text-muted hover:text-text"
            >
              <Icon name="close" size={10} strokeWidth={3} />
            </button>
          </span>
        ) : null}
        {rail ? null : (
          <>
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
          </>
        )}
        <span className="flex-1" />
        <button
          type="button"
          aria-pressed={inStock}
          onClick={() => setInStock((x) => !x)}
          className={chip(inStock)}
          data-testid="store-in-stock"
        >
          {tv("inStock")}
        </button>
        {view === "time" ? null : (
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
        )}
        <span role="group" aria-label={tv("aria")} className={SEG}>
          {PRODUCT_VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={view === v.key}
              aria-label={tv(`views.${v.key}`)}
              title={tv(`views.${v.key}`)}
              onClick={() => setView(v.key)}
              className={segButton(view === v.key)}
              data-testid={`store-view-${v.key}`}
            >
              <Icon name={v.icon} size={14} />
              {view === v.key ? tv(`views.${v.key}`) : null}
            </button>
          ))}
        </span>
        {view === "grid" || view === "look" ? (
          <span role="group" aria-label={tv("sizeAria")} className={SEG}>
            {CARD_SIZES.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={size === k}
                onClick={() => setSize(k)}
                className={segButton(size === k)}
                data-testid={`store-size-${k}`}
              >
                {tv(`sizes.${k}`)}
              </button>
            ))}
          </span>
        ) : null}
      </div>
      {rail ? (
        <div className="grid grid-cols-[214px_minmax(0,1fr)] items-start gap-[22px] max-[900px]:grid-cols-1">
          <aside
            className="sticky top-[70px] rounded-xl border border-line bg-panel px-3.5 pt-3.5 pb-2.5 max-[900px]:static"
            data-testid="store-rail"
          >
            <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {tv("rail.categories")}
            </p>
            <RailButton on={!category} onClick={() => setCategory(null)}>
              <span className="flex-1 text-start">{t("allCategories")}</span>
            </RailButton>
            {cats.map((c) => (
              <RailButton
                key={str(c.code)}
                on={category === str(c.code)}
                onClick={() => setCategory(str(c.code))}
              >
                <span className="min-w-0 flex-1 truncate text-start">{label(c.name, locale)}</span>
                <span className="font-mono text-[11px] opacity-70">{num(c.count)}</span>
              </RailButton>
            ))}
            <p className="m-0 mt-3.5 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {tv("rail.prices")}
            </p>
            {PRICE_BANDS.map((b) => (
              <RailButton
                key={b.key}
                on={band === b.key}
                onClick={() => setBand(band === b.key ? null : b.key)}
              >
                <span className="flex-1 text-start">{tv(`bands.${b.key}`)}</span>
              </RailButton>
            ))}
          </aside>
          <div className="min-w-0">{body}</div>
        </div>
      ) : (
        body
      )}
      <More pagination={pages.pagination} testId="store-products-more" />
      {order === "new" && view !== "time" && groups.length > 1 ? (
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

function RailButton({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "mt-0.5 flex h-[34px] w-full items-center gap-2 rounded-md border-0 px-[9px] text-[13px]",
        on
          ? "bg-panel2 font-bold text-text shadow-[inset_2px_0_0_var(--st)]"
          : "bg-transparent font-semibold text-muted hover:text-text",
      )}
    >
      {children}
    </button>
  );
}

/** Drawing store-desktop, owner view: the first tile adds a product (the product window). */
function AddTile() {
  const t = useTranslations("store.products");
  return (
    <Link
      href={`${dashboardHref("products")}?product=new`}
      className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-hi p-4 text-center text-[14px] font-bold text-text no-underline hover:bg-panel2"
      data-testid="store-add-product"
    >
      <span className="grid size-[46px] place-items-center rounded-strip bg-panel2">
        <Icon name="plus" size={20} strokeWidth={2.4} />
      </span>
      {t("add")}
      <span className="max-w-[170px] text-[12px] font-medium text-muted">{t("addSub")}</span>
    </Link>
  );
}

/**
 * Under each of the owner's cards (drawing store-desktop, owner view): how many buyers wait for
 * it to come back ("Me prévenir quand il revient": a count, never who), "Modifier" (its product
 * window in Ma boutique) and "Publier" (the store's post, in a category community).
 */
function OwnerTools({ product }: { product: Any }) {
  const t = useTranslations("store.owner");
  const id = str(product.id);
  const [waiting, setWaiting] = useState<number | null>(null);
  useEffect(() => {
    const c = new AbortController();
    productAlerts(id, c.signal).then(
      (r) => setWaiting(r.total),
      () => undefined,
    );
    return () => c.abort();
  }, [id]);
  return (
    <>
      {waiting ? (
        <span
          className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-warn-text/50 px-2 text-[11.5px] font-bold text-warn-text"
          data-testid="store-product-waiting"
        >
          <Icon name="bell" size={12} />
          {t("waiting", { n: waiting })}
        </span>
      ) : null}
      <Link
        href={`${dashboardHref("products")}?product=${encodeURIComponent(id)}`}
        className={TOOL}
      >
        <Icon name="pencil" size={12} />
        {t("edit")}
      </Link>
      <Link
        href={`${ROUTES.home}?feed=community&compose=store&product=${encodeURIComponent(id)}`}
        className={TOOL}
      >
        <Icon name="share" size={12} />
        {t("publish")}
      </Link>
    </>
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
