"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { PriceTag } from "@/components/brand";
import { Button, Icon, LoadMore } from "@/components/ui";
import { AppPage, DashboardFrame, DashboardStoreChip } from "@/features/shell";
import { Link } from "@/i18n";
import { RequireAuth } from "@/lib/auth/guard";
import { formatDinars } from "@/lib/money";
import { ROUTES, storeOrderHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  confirmMany,
  listStore,
  packing,
  type StoreOrderRow,
  type StoreOrders,
  type StoreTab,
} from "../api";
import { StoreOrdersBoard } from "./StoreOrdersBoard";

/** The dashboard's tabs that exist so far (drawing: nine; the others come with build map slice 9). */
const TABS: readonly StoreTab[] = ["all", "to_do", "on_the_way", "done"];

/**
 * "Ma boutique › Commandes" (docs/design/dashboard-desktop.dc.html, tab orders; build map ORD-5, ORD-7):
 * the order book and the Marché's orders in one list, what waits for the store first, the amount to
 * collect, bulk confirmation and the packing list. One order opens on its page (`?as=store`).
 */
export function StoreOrdersScreen() {
  const t = useTranslations("orders.store");
  return (
    <RequireAuth
      fallback={<AppPage title={t("title")} narrow />}
      verifiedStore
      denied={
        <AppPage title={t("title")} narrow>
          <p className="text-muted">
            {t("denied")}{" "}
            <Link href={ROUTES.setup} className="font-bold text-text">
              {t("deniedLink")}
            </Link>
          </p>
        </AppPage>
      }
    >
      <StoreOrders />
    </RequireAuth>
  );
}

function StoreOrders() {
  const t = useTranslations("orders.store");
  const locale = useLocale();
  const [tab, setTab] = useState<StoreTab>("to_do");
  const [data, setData] = useState<StoreOrders | null>(null);
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [pack, setPack] = useState<Awaited<ReturnType<typeof packing>> | null>(null);
  // the board by default (drawing); "Tout le carnet" (`?view=list`) is the whole list, page by page
  const board = useSearchParams().get("view") !== "list";

  useEffect(() => {
    if (board) return;
    const c = new AbortController();
    listStore({ tab }, c.signal).then(setData, () => undefined);
    return () => c.abort();
  }, [tab, round, board]);

  // "Voir plus": the next pages of the same tab, after the first one (a new tab or a reload
  // starts again from the first page)
  const key = `${tab}|${round}`;
  const [more, setMore] = useState<{
    key: string;
    items: StoreOrderRow[];
    cursor: string | null;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const extra = more?.key === key ? more : null;
  const cursor = extra ? extra.cursor : (data?.next_cursor ?? null);
  const firstIds = new Set((data?.items ?? []).map((o) => o.id));
  const items = [
    ...(data?.items ?? []),
    ...(extra?.items ?? []).filter((o) => !firstIds.has(o.id)),
  ];
  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listStore({ tab, cursor });
      setMore({ key, items: [...(extra?.items ?? []), ...page.items], cursor: page.next_cursor });
    } catch {
      // the button stays: one more click tries again
    } finally {
      setLoadingMore(false);
    }
  };

  const toConfirm = items.filter((o) => o.next_action === "confirm").map((o) => o.id);

  if (board)
    return (
      <AppPage title={t("title")} titleExtra={<DashboardStoreChip />}>
        <div className="flex flex-col gap-4" data-testid="store-orders">
          <DashboardFrame tab="orders" />
          <StoreOrdersBoard />
        </div>
      </AppPage>
    );

  return (
    <AppPage title={t("title")} titleExtra={<DashboardStoreChip />}>
      <div className="flex flex-col gap-4" data-testid="store-orders">
        <DashboardFrame tab="orders" />

        <dl className="m-0 grid grid-cols-4 overflow-hidden rounded-xl border border-line bg-panel max-[760px]:grid-cols-2">
          {(["to_do", "on_the_way", "done", "all"] as const).map((k) => (
            <div key={k} className="border-e border-line px-4 py-3 last:border-e-0">
              <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t(`tabs.${k}`)}
              </dt>
              <dd className="m-0 font-display text-[22px] font-bold">{data?.counts?.[k] ?? 0}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 text-[13px]">
          {t("toCollect")}{" "}
          <strong className="font-mono">
            {formatDinars(data?.to_collect ?? 0, locale)} {t("dt")}
          </strong>
          <span className="text-muted"> · {t("toCollectNote")}</span>
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t("tabsAria")} className="flex gap-1.5">
            {TABS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  "h-9 rounded-full border px-3 text-[13px] font-bold",
                  tab === k
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-text",
                )}
              >
                {t(`tabs.${k}`)}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          {toConfirm.length > 0 ? (
            <Button
              variant="secondary"
              disabled={picked.length === 0}
              onClick={async () => {
                await confirmMany(picked).catch(() => undefined);
                setPicked([]);
                setRound((n) => n + 1);
              }}
            >
              {t("confirmPicked", { n: picked.length })}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            onClick={async () => setPack(await packing().catch(() => null))}
          >
            <Icon name="box" size={14} /> {t("packing")}
          </Button>
        </div>

        {pack ? (
          <section className="rounded-lg border border-line bg-panel p-3" data-testid="packing">
            <p className="m-0 mb-2 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
              {t("packingK")}
            </p>
            <ul className="m-0 list-none p-0 text-[13px]">
              {(pack.items ?? []).map((p, i) => (
                <li key={i} className="flex justify-between gap-3 border-b border-line2 py-1">
                  <span>
                    {p.quantity} × {p.name}{" "}
                    <span className="text-muted">{Object.values(p.options ?? {}).join(", ")}</span>
                  </span>
                  <span className="font-mono text-[12px] text-muted">
                    {(p.orders ?? []).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {data === null ? null : items.length === 0 ? (
          <p
            className="m-0 rounded-lg border border-dashed border-line p-6 text-center text-muted"
            data-testid="store-orders-empty"
          >
            {t("empty")}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {items.map((o) => (
              <li
                key={o.id}
                className="flex items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3"
                data-testid="store-order-row"
              >
                {o.next_action === "confirm" ? (
                  <input
                    type="checkbox"
                    aria-label={t("pick", { ref: o.reference })}
                    checked={picked.includes(o.id)}
                    onChange={(e) =>
                      setPicked((p) =>
                        e.target.checked ? [...p, o.id] : p.filter((x) => x !== o.id),
                      )
                    }
                  />
                ) : null}
                <Link href={storeOrderHref(o.id)} className="min-w-0 flex-1 text-text no-underline">
                  <span className="block font-mono text-[11px] text-muted">
                    {o.reference} · {o.source === "market" ? t("sourceMarket") : t("sourceBook")}
                    {o.buyer?.nickname
                      ? ` · @${o.buyer.nickname}`
                      : o.buyer_phone_tail
                        ? ` · …${o.buyer_phone_tail}`
                        : ""}
                  </span>
                  <strong className="block truncate text-[14px]">
                    {o.lines_summary?.first_name ?? o.reference}
                    {(o.lines_summary?.count ?? 1) > 1
                      ? ` + ${(o.lines_summary?.count ?? 1) - 1}`
                      : ""}
                  </strong>
                  <span className="text-[12.5px] text-muted">
                    {o.status_name?.[locale as "fr"] ?? o.status}
                  </span>
                </Link>
                {o.next_action ? (
                  <span className="rounded-xs border border-red/60 px-2 py-0.5 text-[11.5px] font-bold text-red">
                    {t(`next.${o.next_action as "confirm"}`)}
                  </span>
                ) : null}
                <PriceTag amount={formatDinars(o.total, locale)} unit={t("dt")} size="sm" />
              </li>
            ))}
          </ul>
        )}
        {data && items.length ? (
          <LoadMore
            pagination={{
              hasMore: !!cursor,
              loadingMore,
              error: null,
              status: "ready",
              loadMore,
            }}
            label={t("more")}
            data-testid="store-orders-more"
          />
        ) : null}
      </div>
    </AppPage>
  );
}
