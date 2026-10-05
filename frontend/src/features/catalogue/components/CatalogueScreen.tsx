"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { RequireAuth } from "@/lib/auth/guard";
import { formatDinars } from "@/lib/money";
import { dashboardHref, productHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getReference, listProducts, type Reference, type ProductRow } from "../api";
import { ProductEditor } from "./ProductEditor";

/** The dashboard's tabs that exist so far (drawing: nine; the others come with build map slice 9). */
const TABS = ["products", "orders"] as const;
const STATUS_FILTERS = ["all", "published", "draft", "sold_out"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

/**
 * "Ma boutique › Produits" (docs/design/dashboard-desktop.dc.html, tab products; build map section 6):
 * the catalogue as cards, filters by state and category, "+ Produit". `?product=new|<id>` opens the
 * product window over the page. A verified store only (the gate is `has_verified_store`).
 */
export function CatalogueScreen() {
  const t = useTranslations("catalogue");
  return (
    <RequireAuth
      fallback={<AppPage title={t("title")} narrow />}
      verifiedStore
      denied={
        <AppPage title={t("title")} narrow>
          <p className="text-muted" data-testid="catalogue-denied">
            {t("denied")}{" "}
            <Link href={ROUTES.setup} className="font-bold text-text">
              {t("deniedLink")}
            </Link>
          </p>
        </AppPage>
      }
    >
      <Catalogue />
    </RequireAuth>
  );
}

function Catalogue() {
  const t = useTranslations("catalogue");
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const [ref, setRef] = useState<Reference | null>(null);
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState("");
  const [layout, setLayout] = useState<"cards" | "table">("cards");
  const [round, setRound] = useState(0);
  // The categories this store sells (from the unfiltered list): the chips show only those.
  const [used, setUsed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState("");
  const editing = params.get("product");
  const key = JSON.stringify([status, category, asked, round]);

  useEffect(() => {
    const c = new AbortController();
    getReference(c.signal).then(setRef, () => undefined);
    return () => c.abort();
  }, []);

  useEffect(() => {
    const c = new AbortController();
    listProducts(
      {
        status: status === "all" ? undefined : status,
        category: category || undefined,
        q: asked || undefined,
      },
      c.signal,
    ).then(
      (out) => {
        setRows(out.items);
        setCursor(out.next_cursor ?? null);
        setCounts(out.counts as unknown as Record<string, number>);
        if (status === "all" && !category && !asked)
          setUsed([...new Set(out.items.map((r) => r.category_code))]);
        setLoaded(key);
      },
      () => setLoaded(key),
    );
    return () => c.abort();
  }, [status, category, asked, key]);

  const more = async () => {
    if (!cursor) return;
    const out = await listProducts({
      status: status === "all" ? undefined : status,
      category: category || undefined,
      q: asked || undefined,
      cursor,
    }).catch(() => null);
    if (!out) return;
    setRows((prev) => [...prev, ...out.items]);
    setCursor(out.next_cursor ?? null);
  };

  const open = useCallback(
    (id: string) =>
      router.push(`${dashboardHref("products")}?product=${encodeURIComponent(id)}`, {
        scroll: false,
      }),
    [router],
  );
  const close = useCallback(() => {
    router.push(dashboardHref("products"), { scroll: false });
    setRound((n) => n + 1);
  }, [router]);

  const catName = useMemo(() => {
    const map = new Map((ref?.categories ?? []).map((c) => [c.code, c.name]));
    const types = new Map((ref?.types ?? []).map((c) => [c.code, c.name]));
    const pick = (n?: { fr: string; ar: string; en: string }) =>
      n ? (n[locale as "fr" | "ar" | "en"] ?? n.fr) : "";
    return {
      category: (code: string) => pick(map.get(code)) || code,
      type: (code: string | null | undefined) => (code ? pick(types.get(code)) || code : ""),
    };
  }, [ref, locale]);

  return (
    <AppPage title={t("title")}>
      <div className="flex flex-col gap-4" data-testid="catalogue">
        <nav aria-label={t("tabsAria")} className="flex gap-4 border-b border-line2">
          {TABS.map((tab) => (
            <Link
              key={tab}
              href={dashboardHref(tab)}
              aria-current={tab === "products" ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 px-1 text-[14px] font-bold no-underline",
                tab === "products" ? "border-red text-text" : "border-transparent text-muted",
              )}
            >
              <Icon name={tab === "products" ? "tag" : "orders"} size={14} /> {t(`tabs.${tab}`)}
            </Link>
          ))}
        </nav>
        <p className="m-0 flex items-center gap-2 text-[13.5px]">
          <span className="size-1.5 rounded-full bg-warn-text" aria-hidden />
          <strong>{t("lead.b")}</strong> <span className="text-text-soft">{t("lead.text")}</span>
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <form
            role="search"
            className="flex h-10 min-w-56 flex-1 items-center gap-2 rounded-md border border-line bg-panel px-3"
            onSubmit={(e) => {
              e.preventDefault();
              setAsked(q.trim());
            }}
          >
            <Icon name="search" size={14} className="text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("searchPh")}
              aria-label={t("searchPh")}
              className="h-full flex-1 border-0 bg-transparent text-[14px] text-text outline-none"
            />
          </form>
          <div role="group" aria-label={t("statusAria")} className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={status === s}
                onClick={() => setStatus(s)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-bold",
                  status === s
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-text",
                )}
              >
                {t(`status.${s}`)}
                <span className="font-mono text-[11.5px] opacity-70">{counts[s] ?? 0}</span>
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <div
            role="group"
            aria-label={t("layoutAria")}
            className="inline-flex rounded-md border border-line p-[3px]"
          >
            {(["cards", "table"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={layout === l}
                onClick={() => setLayout(l)}
                className={cn(
                  "h-8 rounded-sm border-0 px-3 text-[13px] font-bold",
                  layout === l ? "bg-panel2 text-text" : "bg-transparent text-muted",
                )}
              >
                {t(`layout.${l}`)}
              </button>
            ))}
          </div>
          <Button onClick={() => open("new")} data-testid="new-product">
            <Icon name="plus" size={14} /> {t("add")}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="me-1 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            {t("categoryK")}
          </span>
          <button
            type="button"
            aria-pressed={category === ""}
            onClick={() => setCategory("")}
            className={chip(category === "")}
          >
            {t("allCategories")}
          </button>
          {(ref?.categories ?? [])
            .filter((c) => used.includes(c.code) || c.code === category)
            .map((c) => (
              <button
                key={c.code}
                type="button"
                aria-pressed={category === c.code}
                onClick={() => setCategory(category === c.code ? "" : c.code)}
                className={chip(category === c.code)}
              >
                {catName.category(c.code)}
              </button>
            ))}
        </div>

        {loaded !== key ? null : rows.length === 0 ? (
          <div
            className="rounded-lg border border-dashed border-line p-6 text-center"
            data-testid="catalogue-empty"
          >
            <p className="m-0 font-bold">{t("empty.title")}</p>
            <p className="m-0 mt-1 text-[13.5px] text-muted">{t("empty.text")}</p>
            <Button className="mt-3" onClick={() => open("new")}>
              {t("empty.add")}
            </Button>
          </div>
        ) : layout === "cards" ? (
          <ul className="m-0 grid list-none grid-cols-4 gap-3 p-0 max-[1180px]:grid-cols-3 max-[760px]:grid-cols-2">
            {rows.map((r) => (
              <li key={r.id}>
                <ProductCard row={r} onOpen={open} catName={catName} locale={locale} />
              </li>
            ))}
          </ul>
        ) : (
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="text-start font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                <th className="py-2 text-start">{t("table.name")}</th>
                <th className="py-2 text-start">{t("table.status")}</th>
                <th className="py-2 text-end">{t("table.price")}</th>
                <th className="py-2 text-end">{t("table.stock")}</th>
                <th className="py-2 text-end">{t("table.complete")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line2">
                  <td className="py-2">
                    <button
                      type="button"
                      className="border-0 bg-transparent p-0 text-start font-bold text-text"
                      onClick={() => open(r.id)}
                    >
                      {r.name || t("untitled")}
                    </button>
                  </td>
                  <td className="py-2 text-muted">{t(`states.${stateOf(r)}`)}</td>
                  <td className="py-2 text-end font-mono">
                    {r.price ? `${formatDinars(r.promo_price ?? r.price, locale)} ${t("dt")}` : "—"}
                  </td>
                  <td className="py-2 text-end font-mono">{r.stock_total}</td>
                  <td className="py-2 text-end font-mono">{r.completeness} %</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {cursor ? (
          <div className="flex justify-center">
            <Button variant="secondary" onClick={() => void more()}>
              {t("more")}
            </Button>
          </div>
        ) : null}
      </div>
      {editing && ref ? (
        <ProductEditor id={editing} reference={ref} onClose={close} onCreated={(id) => open(id)} />
      ) : null}
    </AppPage>
  );
}

const chip = (on: boolean) =>
  cn(
    "inline-flex h-8 items-center rounded-full border px-3 text-[12.5px] font-bold",
    on ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
  );

type State = "draft" | "review" | "scheduled" | "published" | "paused" | "refused" | "soldOut";

function stateOf(r: ProductRow): State {
  if (r.status === "published" && r.sold_out) return "soldOut";
  const s = r.status as State;
  return ["draft", "review", "scheduled", "published", "paused", "refused"].includes(s)
    ? s
    : "draft";
}

/** One product of the catalogue (drawing: photo with its price tag and a state badge, the facts). */
function ProductCard({
  row,
  onOpen,
  catName,
  locale,
}: {
  row: ProductRow;
  onOpen: (id: string) => void;
  catName: { category: (c: string) => string; type: (c: string | null | undefined) => string };
  locale: string;
}) {
  const t = useTranslations("catalogue");
  const [copied, setCopied] = useState(false);
  const state = stateOf(row);
  return (
    <article
      className="overflow-hidden rounded-lg border border-line bg-panel"
      data-testid="catalogue-card"
      aria-label={row.name || t("untitled")}
    >
      <button
        type="button"
        onClick={() => onOpen(row.id)}
        className="relative block h-44 w-full border-0 bg-transparent p-0"
      >
        <ProductPhoto
          url={row.photo?.thumb_url ?? row.photo?.url}
          seed={row.id + 0}
          className="size-full"
          dim={state === "soldOut"}
          category={row.category_code}
        />
        {state !== "published" ? (
          <span className="absolute top-2 right-2 rounded-xs border border-on-photo/40 bg-mask/60 px-2 py-0.5 font-mono text-[10.5px] font-bold tracking-[0.08em] text-on-photo uppercase">
            {t(`states.${state}`)}
          </span>
        ) : null}
        {row.price ? (
          <PriceTag
            amount={formatDinars(row.promo_price ?? row.price, locale)}
            unit={t("dt")}
            size="sm"
            className="absolute bottom-2 left-2"
          />
        ) : null}
      </button>
      <div className="flex flex-col gap-1 px-3 py-2.5">
        <strong className="truncate text-[14px]">{row.name || t("untitled")}</strong>
        <span className="truncate text-[12px] text-muted">
          {catName.category(row.category_code)}
          {row.type_code ? ` · ${catName.type(row.type_code)}` : ""}
        </span>
        {row.hashtags.length > 0 ? (
          <span className="truncate font-mono text-[11.5px] text-warn-text">
            {row.hashtags.map((h) => `#${h}`).join(" ")}
          </span>
        ) : null}
        <span className="flex items-center gap-2 text-[12px]">
          <span className="text-muted">{t("stock", { n: row.stock_total })}</span>
          <span className="flex-1" />
          <span className="font-mono text-muted">{row.completeness} %</span>
        </span>
        <div className="mt-1 flex gap-1 border-t border-line2 pt-1.5 text-[12.5px]">
          <button
            type="button"
            onClick={() => onOpen(row.id)}
            className="h-7 rounded-md border-0 bg-transparent px-1.5 font-bold text-text"
          >
            {t("edit")}
          </button>
          {row.status === "published" ? (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    `${window.location.origin}${productHref(row.id)}`,
                  );
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
              className="h-7 rounded-md border-0 bg-transparent px-1.5 font-bold text-text"
            >
              {copied ? t("copied") : t("share")}
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
