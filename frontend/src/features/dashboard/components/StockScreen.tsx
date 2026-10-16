"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import { dashboardHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  getReleases,
  getStock,
  optionAxes,
  receiveStock,
  type Releases,
  type StockBoard,
} from "../api";
import { cellKey, cellLabel, toldOnReception, valueNamer } from "../tools";
import { StoreGate } from "./StoreGate";

/**
 * "Ma boutique › Produits › Stock" (drawing dashboard-desktop, products / stock; build map DSH-8):
 * each product's cells with their stock, the last 14 days' sales, the days left and the waiting
 * list; a reception adds several quantities at once (the waiting list is told).
 */
export function StockScreen() {
  return (
    <StoreGate>
      <DashboardFrame tab="products" sub="stock">
        <Stock />
      </DashboardFrame>
    </StoreGate>
  );
}

/** "Ma boutique › Produits › Sorties": scheduled products, and how the last ones started. */
export function ReleasesScreen() {
  return (
    <StoreGate>
      <DashboardFrame tab="products" sub="releases">
        <ReleasesBox />
      </DashboardFrame>
    </StoreGate>
  );
}

function Stock() {
  const locale = useLocale();
  const [s, setS] = useState<StockBoard | null>(null);
  const [axes, setAxes] = useState<Awaited<ReturnType<typeof optionAxes>> | undefined>();
  const [round, setRound] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    getStock(c.signal).then(setS, () => undefined);
    return () => c.abort();
  }, [round]);
  useEffect(() => {
    const c = new AbortController();
    optionAxes(c.signal).then(setAxes, () => undefined);
    return () => c.abort();
  }, []);
  if (!s) return null;
  const name = valueNamer(axes, locale);
  return (
    <section className="flex flex-col gap-3" data-testid="stock-tab">
      {s.products.map((p) => (
        <Reception key={p.product_id} p={p} name={name} onDone={() => setRound((n) => n + 1)} />
      ))}
    </section>
  );
}

function Reception({
  p,
  name,
  onDone,
}: {
  p: StockBoard["products"][number];
  name: (axis: string, code: string) => string;
  onDone: () => void;
}) {
  const t = useTranslations("dashboard.stock");
  const [qty, setQty] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  // the readers told by the last reception: the server tells them in the background, so the
  // waiting count may still show them for a moment; the cell says "prévenus" instead
  const [told, setTold] = useState<{ keys: string[]; n: number } | null>(null);
  const cells = p.cells
    .map((c, i) => ({ options: c.options, quantity: Number(qty[i] ?? 0) }))
    .filter((c) => c.quantity > 0);
  return (
    <article className="rounded-xl border border-line bg-panel p-4" data-testid="stock-product">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`${dashboardHref("products")}?product=${encodeURIComponent(p.product_id)}`}
          className="min-w-0 flex-1 text-[14px] font-bold text-text"
        >
          {p.name}
        </Link>
        <span className="text-[12.5px] text-muted">{t("total", { n: p.total })}</span>
        <span className="text-[12.5px] text-muted">{t("forecast", { n: p.forecast_14d })}</span>
      </div>
      <table className="mt-2 w-full border-collapse text-[12.5px]">
        <thead>
          <tr className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            <th className="py-1 text-start font-normal">{t("col.cell")}</th>
            <th className="py-1 text-end font-normal">{t("col.stock")}</th>
            <th className="py-1 text-end font-normal">{t("col.sold")}</th>
            <th className="py-1 text-end font-normal">{t("col.days")}</th>
            <th className="py-1 text-end font-normal">{t("col.waiting")}</th>
            <th className="py-1 text-end font-normal">{t("col.received")}</th>
          </tr>
        </thead>
        <tbody>
          {p.cells.map((c, i) => (
            <tr key={i} className="border-t border-line2">
              <td className="py-1.5">{cellLabel(c.options, name) || "—"}</td>
              <td
                className={cn(
                  "py-1.5 text-end font-mono",
                  c.stock === 0 && "font-bold text-warn-text",
                )}
              >
                {c.stock}
              </td>
              <td className="py-1.5 text-end font-mono">{c.sold_14d}</td>
              <td className="py-1.5 text-end font-mono">{c.days_left ?? "—"}</td>
              <td className="py-1.5 text-end font-mono">
                {told?.keys.includes(cellKey(c.options)) ? (
                  <span className="font-sans text-[12px] text-green">{t("toldCell")}</span>
                ) : (
                  c.waiting || ""
                )}
              </td>
              <td className="py-1.5 text-end">
                <input
                  inputMode="numeric"
                  aria-label={t("receivedAria", { cell: cellLabel(c.options, name) })}
                  value={qty[i] ?? ""}
                  onChange={(e) => setQty({ ...qty, [i]: e.target.value.replace(/\D/g, "") })}
                  className="h-7 w-16 rounded-md border border-line bg-input px-2 text-end font-mono text-[12.5px] text-text"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex items-center justify-end gap-3">
        {told && told.n > 0 ? (
          <p role="status" className="m-0 text-[12.5px] text-green" data-testid="stock-told">
            {t("told", { n: told.n })}
          </p>
        ) : null}
        <Button
          size="sm"
          disabled={!cells.length || busy}
          onClick={async () => {
            setBusy(true);
            const received = Object.fromEntries(
              Object.entries(qty).map(([i, v]) => [Number(i), Number(v || 0)]),
            );
            await receiveStock(p.product_id, cells).then(
              () => {
                setTold(toldOnReception(p.cells, received));
                setQty({});
                onDone();
              },
              () => undefined,
            );
            setBusy(false);
          }}
          data-testid="stock-receive"
        >
          {t("receive")}
        </Button>
      </div>
    </article>
  );
}

function ReleasesBox() {
  const t = useTranslations("dashboard.releases");
  const format = useFormatter();
  const [r, setR] = useState<Releases | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getReleases(c.signal).then(setR, () => undefined);
    return () => c.abort();
  }, []);
  if (!r) return null;
  return (
    <section className="grid grid-cols-2 gap-4 max-[900px]:grid-cols-1" data-testid="releases-tab">
      <div className="rounded-xl border border-line bg-panel p-4">
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("upcomingK")}
        </p>
        {r.upcoming.length === 0 ? (
          <p className="m-0 mt-2 text-[13px] text-muted">{t("noneUpcoming")}</p>
        ) : null}
        <ul className="m-0 mt-2 list-none p-0 text-[13px]">
          {r.upcoming.map((x) => (
            <li
              key={x.product_id}
              className="flex justify-between gap-2 border-b border-line2 py-1.5"
            >
              <span>{x.name}</span>
              <span className="font-mono text-muted">
                {format.dateTime(new Date(x.publish_at), {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl border border-line bg-panel p-4">
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("recentK")}
        </p>
        <ul className="m-0 mt-2 list-none p-0 text-[13px]">
          {r.recent.map((x) => (
            <li
              key={x.product_id}
              className="flex flex-wrap justify-between gap-2 border-b border-line2 py-1.5"
            >
              <span>{x.name}</span>
              <span className="text-muted">
                {t("firstWeek", { views: x.views_7d, orders: x.orders_7d, saves: x.saves_7d })}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
