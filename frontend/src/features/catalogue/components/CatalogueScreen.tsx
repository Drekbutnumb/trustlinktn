"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Presence } from "@/components/motion";
import { Button, Icon } from "@/components/ui";
import { AppPage, DashboardFrame, DashboardStoreChip } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { RequireAuth } from "@/lib/auth/guard";
import { formatDinars } from "@/lib/money";
import { dashboardHref, productHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  createProductWith,
  getProduct,
  getReference,
  limitOf,
  listProducts,
  patchProduct,
  pause,
  publish,
  putVariants,
  removeProduct,
  type Reference,
  type ProductRow,
} from "../api";
import {
  BULK_ACTIONS,
  copyOf,
  cutPrice,
  emptyCells,
  planOf,
  PRICE_CUT,
  type BulkAction,
} from "../tools";
import { OriginalsBlock } from "./OriginalsBlock";
import { ProductEditor } from "./ProductEditor";

/** The dashboard's tabs that exist so far (drawing: nine; the others come with build map slice 9). */
const STATUS_FILTERS = ["all", "published", "draft", "sold_out"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

/** The products whose switch "en vente" can flip (pause / resume over the existing routes). */
const SWITCHABLE = ["published", "paused"];

/**
 * "Ma boutique › Produits" (docs/design/dashboard-desktop.dc.html, tab products; build map section 6):
 * the catalogue as cards, filters by state and category, "+ Produit". `?product=new|<id>` opens the
 * product window over the page (`&name=&tags=` fill a new one: "Créer ce produit" of the Marché
 * tab). Each product can be ticked for the bulk bar, paused or put back on sale, duplicated or
 * deleted (soft: the orders in progress keep it). Under the list, the store's original photos.
 * A verified store only (the gate is `has_verified_store`).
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
  const tl = useTranslations("catalogue.list");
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
  // The bulk bar: the ticked products, what the last action did.
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [note, setNote] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const editing = params.get("product");
  const prefillName = params.get("name");
  const prefillTags = params.get("tags");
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
  const reload = () => setRound((n) => n + 1);

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const chosen = rows.filter((r) => selected.has(r.id));

  /** One bulk action over the ticked products, one call each (the existing routes). */
  const runBulk = async (action: BulkAction) => {
    const plan = planOf(action, chosen);
    setWorking(true);
    setNote(null);
    let done = 0;
    for (const step of plan) {
      const row = rows.find((r) => r.id === step.id);
      try {
        if (step.move === "price" && row?.price)
          await patchProduct(step.id, { price: cutPrice(row.price, PRICE_CUT) });
        else if (step.move === "publish") await publish(step.id, null);
        else if (step.move === "resume") await pause(step.id, false);
        else if (step.move === "pause") await pause(step.id, true);
        done += 1;
      } catch {
        // counted below: the sheet is not complete, or its state does not allow it
      }
    }
    const failed = chosen.length - done;
    setNote(
      [done ? tl("bulkDone", { n: done }) : "", failed ? tl("bulkFailed", { n: failed }) : ""]
        .filter(Boolean)
        .join(" "),
    );
    setSelected(new Set());
    setWorking(false);
    reload();
  };

  /** "Dupliquer": a draft with the same fields, options and hashtags (no photo, stock at 0). */
  const duplicate = async (id: string) => {
    setNote(null);
    try {
      const p = await getProduct(id);
      const name = tl("copyName", { name: p.name || t("untitled") });
      const copy = await createProductWith(
        copyOf(p, name, ref ? limitOf(ref, "name_max", 120) : 120),
      );
      if (p.variants.length) await putVariants(copy.id, emptyCells(p));
      open(copy.id);
    } catch {
      setNote(tl("failed"));
    }
  };

  const remove = async (id: string) => {
    setNote(null);
    try {
      await removeProduct(id);
      setSelected((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
      reload();
    } catch {
      setNote(tl("failed"));
    }
  };

  /** The switch "en vente": a published product pauses, a paused one goes back on sale. */
  const flip = async (row: ProductRow) => {
    setNote(null);
    try {
      const out = await pause(row.id, row.status === "published");
      setRows((list) => list.map((r) => (r.id === row.id ? { ...r, status: out.status } : r)));
    } catch {
      setNote(tl("failed"));
    }
  };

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

  const prefill = useMemo(
    () =>
      editing === "new" && (prefillName || prefillTags)
        ? {
            name: prefillName ?? undefined,
            hashtags: (prefillTags ?? "").split(",").filter(Boolean),
          }
        : undefined,
    [editing, prefillName, prefillTags],
  );

  const actions = {
    onOpen: open,
    onToggle: toggle,
    onDuplicate: (id: string) => void duplicate(id),
    onRemove: (id: string) => void remove(id),
    onFlip: (row: ProductRow) => void flip(row),
  };

  return (
    <AppPage title={t("title")} titleExtra={<DashboardStoreChip />}>
      <div className="flex flex-col gap-4" data-testid="catalogue">
        <DashboardFrame tab="products" sub="catalog" />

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

        {chosen.length ? (
          <div
            role="region"
            aria-label={tl("bulkAria")}
            className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-tile border border-text bg-panel py-2 ps-3.5 pe-2.5 shadow-md"
            data-testid="catalogue-bulk"
          >
            <strong className="text-[13.5px]">{tl("selected", { n: chosen.length })}</strong>
            <span className="flex-1" />
            {BULK_ACTIONS.map((a) => (
              <Button
                key={a}
                size="sm"
                variant={a === "publish" ? "primary" : "secondary"}
                disabled={working || planOf(a, chosen).length === 0}
                onClick={() => void runBulk(a)}
                data-testid={`bulk-${a}`}
              >
                {tl(`bulk.${a}`)}
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              disabled={working}
              onClick={() => setSelected(new Set())}
            >
              {tl("clear")}
            </Button>
          </div>
        ) : null}
        {note ? (
          <p role="status" className="m-0 text-[13px] text-muted" data-testid="catalogue-note">
            {note}
          </p>
        ) : null}

        {loaded !== key ? null : rows.length === 0 ? (
          <div
            className="rounded-lg border border-dashed border-line p-6 text-center"
            data-testid="catalogue-empty"
            data-guide="products"
          >
            <p className="m-0 font-bold">{t("empty.title")}</p>
            <p className="m-0 mt-1 text-[13.5px] text-muted">{t("empty.text")}</p>
            <Button className="mt-3" onClick={() => open("new")}>
              {t("empty.add")}
            </Button>
          </div>
        ) : layout === "cards" ? (
          <ul
            className="m-0 grid list-none grid-cols-4 gap-3 p-0 max-[1180px]:grid-cols-3 max-[760px]:grid-cols-2"
            data-guide="products"
          >
            {rows.map((r) => (
              <li key={r.id}>
                <ProductCard
                  row={r}
                  catName={catName}
                  locale={locale}
                  selected={selected.has(r.id)}
                  {...actions}
                />
              </li>
            ))}
          </ul>
        ) : (
          <table className="w-full border-collapse text-[13.5px]" data-guide="products">
            <thead>
              <tr className="text-start font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                <th className="w-8 py-2">
                  <span className="sr-only">{tl("bulkAria")}</span>
                </th>
                <th className="py-2 text-start">{t("table.name")}</th>
                <th className="py-2 text-start">{t("table.status")}</th>
                <th className="py-2 text-end">{t("table.price")}</th>
                <th className="py-2 text-end">{t("table.stock")}</th>
                <th className="py-2 text-end">{t("table.complete")}</th>
                <th className="py-2">
                  <span className="sr-only">{t("edit")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line2" data-testid="catalogue-row">
                  <td className="py-2">
                    <Tick
                      on={selected.has(r.id)}
                      label={tl("select", { name: r.name || t("untitled") })}
                      onClick={() => toggle(r.id)}
                    />
                  </td>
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
                  <td className="py-2">
                    <RowActions row={r} {...actions} compact />
                  </td>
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
        <OriginalsBlock />
      </div>
      <Presence when={editing && ref ? editing : null}>
        {(id) =>
          ref ? (
            <ProductEditor
              id={id}
              reference={ref}
              onClose={close}
              onCreated={(created) => open(created)}
              prefill={prefill}
            />
          ) : null
        }
      </Presence>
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

interface Actions {
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onFlip: (row: ProductRow) => void;
}

/** The tick of the bulk bar (drawn on the photo's corner). */
function Tick({
  on,
  label,
  onClick,
  onPhoto = false,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
  onPhoto?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid size-6 place-items-center rounded-xs border p-0",
        on
          ? "border-text bg-text text-bg"
          : onPhoto
            ? "border-on-photo/70 bg-mask/50 text-on-photo"
            : "border-line-hi bg-transparent text-text",
      )}
      data-testid="catalogue-tick"
    >
      {on ? <Icon name="check" size={12} strokeWidth={3} /> : null}
    </button>
  );
}

/** "Dupliquer", "Supprimer" (asked first) and the switch "en vente" of one product. */
function RowActions({
  row,
  onDuplicate,
  onRemove,
  onFlip,
  compact = false,
}: Omit<Actions, "onOpen" | "onToggle"> & { row: ProductRow; compact?: boolean }) {
  const t = useTranslations("catalogue");
  const tl = useTranslations("catalogue.list");
  const [asking, setAsking] = useState(false);
  const name = row.name || t("untitled");
  if (asking)
    return (
      <span
        className="flex flex-wrap items-center justify-end gap-1.5 text-[12px]"
        role="group"
        data-testid="remove-ask"
      >
        <span className="text-muted">{tl("removeAsk")}</span>
        <Button size="sm" onClick={() => onRemove(row.id)} data-testid="remove-yes">
          {tl("removeYes")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
          {tl("cancel")}
        </Button>
      </span>
    );
  return (
    <span className={cn("flex items-center gap-1", compact ? "justify-end" : "")}>
      <button
        type="button"
        onClick={() => onDuplicate(row.id)}
        className="h-7 rounded-md border-0 bg-transparent px-1.5 text-[12.5px] font-bold text-text"
        data-testid="product-duplicate"
      >
        {tl("duplicate")}
      </button>
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="h-7 rounded-md border-0 bg-transparent px-1.5 text-[12.5px] font-bold text-muted hover:text-red-text"
        data-testid="product-remove"
      >
        {tl("remove")}
      </button>
      {SWITCHABLE.includes(row.status) ? (
        <button
          type="button"
          role="switch"
          aria-checked={row.status === "published"}
          aria-label={tl("onSale", { name })}
          onClick={() => onFlip(row)}
          className={cn(
            "relative ms-1 h-6 w-10 shrink-0 rounded-full border border-line-hi",
            row.status === "published" ? "bg-green" : "bg-panel2",
          )}
          data-testid="product-switch"
        >
          <span
            className={cn(
              "absolute top-[2px] size-[18px] rounded-full bg-text transition-[inset-inline-start] duration-normal",
              row.status === "published" ? "start-[18px]" : "start-[2px]",
            )}
          />
        </button>
      ) : null}
    </span>
  );
}

/** One product of the catalogue (drawing: photo with its price tag and a state badge, the facts). */
function ProductCard({
  row,
  catName,
  locale,
  selected,
  ...actions
}: Actions & {
  row: ProductRow;
  catName: { category: (c: string) => string; type: (c: string | null | undefined) => string };
  locale: string;
  selected: boolean;
}) {
  const t = useTranslations("catalogue");
  const tl = useTranslations("catalogue.list");
  const [copied, setCopied] = useState(false);
  const state = stateOf(row);
  const { onOpen, onToggle } = actions;
  return (
    <article
      className={cn(
        "overflow-hidden rounded-lg border bg-panel",
        selected ? "border-text" : "border-line",
      )}
      data-testid="catalogue-card"
      aria-label={row.name || t("untitled")}
    >
      <div className="relative h-44">
        <button
          type="button"
          onClick={() => onOpen(row.id)}
          className="relative block size-full border-0 bg-transparent p-0"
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
        <span className="absolute top-2 left-2">
          <Tick
            on={selected}
            label={tl("select", { name: row.name || t("untitled") })}
            onClick={() => onToggle(row.id)}
            onPhoto
          />
        </span>
      </div>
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
        <div className="mt-1 flex flex-wrap gap-1 border-t border-line2 pt-1.5 text-[12.5px]">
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
          {row.status === "published" ? (
            <Link
              href={`${ROUTES.home}?feed=community&share=${row.id}`}
              className="inline-flex h-7 items-center rounded-md px-1.5 font-bold text-text no-underline"
              data-testid="share-community"
            >
              {t("shareCommunity")}
            </Link>
          ) : null}
        </div>
        <RowActions row={row} {...actions} />
      </div>
    </article>
  );
}
