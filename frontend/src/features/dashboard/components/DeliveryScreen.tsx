"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui";
import { StoreDeliveryEditor } from "@/features/setup";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
import { orderHref, ROUTES } from "@/lib/routes";

import {
  getBoard,
  getDelivery,
  listCarriers,
  markCameBack,
  markRemitted,
  storeReference,
  type Board,
  type CarrierRow,
} from "../api";
import { CASH_COLUMNS, LATE_DAYS } from "../data";
import { csvOf } from "../tools";
import { useSub } from "../useSub";
import { StoreGate } from "./StoreGate";

/** "Signaler cette société": the claim window about the delivery company of this order. */
function reportHref(orderId: string): string {
  return `${ROUTES.newClaim}?order=${encodeURIComponent(orderId)}&about=company`;
}

function ReportCompany({ orderId }: { orderId: string }) {
  const t = useTranslations("dashboard.delivery.report");
  return (
    <Link
      href={reportHref(orderId)}
      className="text-[12.5px] font-bold text-muted underline-offset-[3px] hover:text-text hover:underline"
      data-testid="report-company"
    >
      {t("company")}
    </Link>
  );
}

type Any = Record<string, unknown>;

/**
 * "Ma boutique › Livraison" (drawing dashboard-desktop, tab delivery; build map DLV-2, DLV-4):
 * the zones and fees, the parcels on the way, the returns ("le colis est revenu"), the money the
 * carriers still hold ("payé" per parcel). The store's own carrier account; no money passes here.
 */
export function DeliveryScreen() {
  return (
    <StoreGate>
      <DeliveryTab />
    </StoreGate>
  );
}

function DeliveryTab() {
  const { sub, setSub } = useSub("delivery");
  const [board, setBoard] = useState<Board | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    getBoard(c.signal).then(setBoard, () => undefined);
    return () => c.abort();
  }, [round]);
  const reload = () => setRound((n) => n + 1);
  return (
    <DashboardFrame tab="delivery" sub={sub} onSub={setSub}>
      <div data-testid="delivery-tab">
        {sub === "carriers" ? (
          <Carriers board={board} />
        ) : sub === "zones" ? (
          <Zones />
        ) : sub === "transit" ? (
          <Transit board={board} />
        ) : sub === "returns" ? (
          <Returns board={board} onDone={reload} />
        ) : (
          <Cash board={board} onDone={reload} />
        )}
      </div>
    </DashboardFrame>
  );
}

function Zones() {
  const t = useTranslations("dashboard.delivery.zones");
  const locale = useLocale();
  // the zones, fees and delays are edited in place, with the set-up's own editor (open question 65)
  const [editing, setEditing] = useState(false);
  const [d, setD] = useState<Any | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    const c = new AbortController();
    getDelivery(c.signal).then(
      (x) => setD(x as Any),
      () => undefined,
    );
    storeReference(c.signal).then(
      (r) =>
        setNames(
          Object.fromEntries(
            (((r as Any).governorates as Any[]) ?? []).map((g) => [
              String(g.code),
              nameOf(g.name, locale),
            ]),
          ),
        ),
      () => undefined,
    );
    return () => c.abort();
  }, [locale]);
  const zones = ((d?.zones as Any[]) ?? []).filter((z) => z.served !== false);
  return (
    <section className="flex flex-col gap-3" data-testid="delivery-zones">
      <p className="m-0 text-[13.5px] text-muted">
        {zones.length || !d
          ? t("lead", { n: zones.length })
          : d.flat_fee != null
            ? // one fee for the whole country (a fee plan, no zone by zone)
              t("flat", {
                fee: formatDinars(d.flat_fee as string, locale),
                south: formatDinars((d.south_fee ?? d.flat_fee) as string, locale),
              })
            : t("lead", { n: 0 })}{" "}
        <button
          type="button"
          aria-expanded={editing}
          onClick={() => setEditing((v) => !v)}
          className="border-0 bg-transparent p-0 font-bold text-text underline"
          data-testid="zones-edit"
        >
          {editing ? t("editClose") : t("edit")}
        </button>
      </p>
      {editing ? <StoreDeliveryEditor /> : null}
      <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 max-[900px]:grid-cols-2 max-[560px]:grid-cols-1">
        {zones.map((z) => (
          <li
            key={String(z.governorate)}
            className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2.5 text-[13px]"
          >
            <strong className="min-w-0 flex-1 truncate">
              {names[String(z.governorate)] ?? String(z.governorate)}
            </strong>
            <span className="font-mono text-[12px]">
              {z.fee != null ? `${formatDinars(z.fee as string, locale)} ${t("dt")}` : "—"}
            </span>
            <span className="font-mono text-[11.5px] text-muted">
              {z.delay_days != null ? t("days", { n: Number(z.delay_days) }) : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Transit({ board }: { board: Board | null }) {
  const t = useTranslations("dashboard.delivery.transit");
  const locale = useLocale();
  const rows = board?.transit ?? [];
  return (
    <section data-testid="delivery-transit">
      {board && rows.length === 0 ? (
        <p className="m-0 text-[13.5px] text-muted">{t("none")}</p>
      ) : null}
      <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
        {rows.map((r) => (
          <li
            key={r.order_id}
            className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13.5px]"
          >
            <Link href={orderHref(r.order_id)} className="font-mono font-bold text-text">
              {r.reference}
            </Link>
            <span className="text-muted">{r.carrier?.name ?? t("noCarrier")}</span>
            <span className="text-muted">{nameOf(r.governorate?.name, locale)}</span>
            <span className="flex-1" />
            {r.days >= LATE_DAYS ? <ReportCompany orderId={r.order_id} /> : null}
            <span
              className={
                r.days >= 5
                  ? "font-mono text-[12px] font-bold text-warn-text"
                  : "font-mono text-[12px] text-muted"
              }
            >
              {t("days", { n: r.days })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Returns({ board, onDone }: { board: Board | null; onDone: () => void }) {
  const t = useTranslations("dashboard.delivery.returns");
  const locale = useLocale();
  const format = useFormatter();
  const rows = board?.returns ?? [];
  return (
    <section data-testid="delivery-returns">
      {board && rows.length === 0 ? (
        <p className="m-0 text-[13.5px] text-muted">{t("none")}</p>
      ) : null}
      <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
        {rows.map((r) => (
          <li
            key={r.order_id}
            className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13.5px]"
          >
            <Link href={orderHref(r.order_id)} className="font-mono font-bold text-text">
              {r.reference}
            </Link>
            <span className="text-muted">{nameOf(r.governorate?.name, locale)}</span>
            <span className="flex-1" />
            <ReportCompany orderId={r.order_id} />
            {r.came_back ? (
              <span className="text-[12.5px] font-bold text-green">
                {t("back", {
                  date: r.return_received_at
                    ? format.dateTime(new Date(r.return_received_at), {
                        day: "numeric",
                        month: "short",
                      })
                    : "",
                })}
              </span>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                data-testid="came-back"
                onClick={() => void markCameBack(r.order_id).then(onDone, () => undefined)}
              >
                {t("cameBack")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cash({ board, onDone }: { board: Board | null; onDone: () => void }) {
  const t = useTranslations("dashboard.delivery.cash");
  const te = useTranslations("dashboard.delivery.export");
  const locale = useLocale();
  const format = useFormatter();
  const [exported, setExported] = useState(false);
  const cash = board?.cash;
  const money = (v: unknown) => `${formatDinars(v as string, locale)} ${t("dt")}`;
  /** "Exporter la liste": the parcels whose cash is waiting, as loaded, in a CSV file. */
  const exportList = () => {
    const rows = (cash?.orders ?? []).map((o) => [
      o.reference,
      o.carrier?.name ?? "",
      String(o.amount),
      o.delivered_at
        ? format.dateTime(new Date(o.delivered_at), {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
          })
        : "",
      o.days,
    ]);
    const text = csvOf(
      CASH_COLUMNS.map((c) => te(`columns.${c}`)),
      rows,
    );
    // a byte-order mark first: spreadsheets then read the accents right
    const url = URL.createObjectURL(new Blob(["﻿", text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = te("file");
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExported(true);
    window.setTimeout(() => setExported(false), 1500);
  };
  return (
    <section className="flex flex-col gap-4" data-testid="delivery-cash">
      <dl className="m-0 grid grid-cols-3 overflow-hidden rounded-xl border border-line2 bg-input max-[700px]:grid-cols-1">
        {(["waiting", "waiting_over", "paid_back_30_days"] as const).map((k) => (
          <div key={k} className="border-e border-line2 px-4 py-3.5 last:border-e-0">
            <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t(k)}
            </dt>
            <dd
              className={
                k === "waiting_over" && Number(cash?.[k] ?? 0) > 0
                  ? "m-0 mt-1 font-display text-[22px] font-bold text-warn-text"
                  : "m-0 mt-1 font-display text-[22px] font-bold"
              }
            >
              {money(cash?.[k] ?? 0)}
            </dd>
          </div>
        ))}
      </dl>
      {(board?.carriers ?? []).length ? (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {board!.carriers.map((c) => (
            <li
              key={c.code}
              className="rounded-lg border border-line bg-panel px-3 py-2 text-[12.5px]"
            >
              <strong>{c.name}</strong> ·{" "}
              {t("carrierLine", { n: c.in_transit, waiting: money(c.cash_waiting) })}
            </li>
          ))}
        </ul>
      ) : null}
      {(cash?.orders ?? []).length ? (
        <div className="flex justify-end">
          <Button size="sm" variant="secondary" onClick={exportList} data-testid="cash-export">
            {exported ? te("done") : te("go")}
          </Button>
        </div>
      ) : null}
      <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
        {(cash?.orders ?? []).map((o) => (
          <li
            key={o.order_id}
            className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13.5px]"
          >
            <Link href={orderHref(o.order_id)} className="font-mono font-bold text-text">
              {o.reference}
            </Link>
            <span className="text-muted">{o.carrier?.name ?? ""}</span>
            <span className="font-mono">{money(o.amount)}</span>
            <span
              className={
                o.days > 7 ? "text-[12px] font-bold text-warn-text" : "text-[12px] text-muted"
              }
            >
              {t("since", { n: o.days })}
            </span>
            <span className="flex-1" />
            <Button
              size="sm"
              variant="secondary"
              data-testid="remitted"
              onClick={() => void markRemitted(o.order_id).then(onDone, () => undefined)}
            >
              {t("paid")}
            </Button>
          </li>
        ))}
      </ul>
      <p className="m-0 text-[12px] text-muted">{t("note")}</p>
    </section>
  );
}

function nameOf(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}

/**
 * "Transporteurs": each delivery company with its public numbers (all stores' parcels: the delay,
 * the parcels that came back, delivered on the first try), the ones this store uses first. The
 * carriers' own accounts are not connected here (the connectors were dropped).
 */
function Carriers({ board }: { board: Board | null }) {
  const t = useTranslations("dashboard.delivery.carriers");
  const [rows, setRows] = useState<CarrierRow[] | null>(null);
  useEffect(() => {
    const c = new AbortController();
    listCarriers(c.signal).then(setRows, () => setRows([]));
    return () => c.abort();
  }, []);
  const mine = new Set((board?.carriers ?? []).map((c) => c.code));
  const sorted = [...(rows ?? [])].sort(
    (a, b) => Number(mine.has(b.code)) - Number(mine.has(a.code)),
  );
  const pct = (part: number, all: number) => (all ? Math.round((part / all) * 100) : 0);
  return (
    <section className="flex flex-col" data-testid="delivery-carriers">
      <ul className="m-0 grid list-none grid-cols-3 gap-3.5 p-0 max-[1000px]:grid-cols-2 max-[640px]:grid-cols-1">
        {sorted.map((c) => {
          const s = c.stats;
          const used = mine.has(c.code);
          const lines: { k: string; v: string; bar: number }[] = s.enough_data
            ? [
                {
                  k: t("delay"),
                  v: t("days", { n: s.avg_days_to_deliver ?? 0 }),
                  bar: Math.min(100, ((s.avg_days_to_deliver ?? 0) / 7) * 100),
                },
                {
                  k: t("returned"),
                  v: `${pct(s.returned + s.refused, s.orders)} %`,
                  bar: pct(s.returned + s.refused, s.orders),
                },
                {
                  k: t("delivered"),
                  v: `${Math.round((s.delivered_rate ?? 0) * 100)} %`,
                  bar: Math.round((s.delivered_rate ?? 0) * 100),
                },
              ]
            : [];
          return (
            <li
              key={c.code}
              className={
                used
                  ? "min-w-0 rounded-xl border border-(--tint) bg-panel px-4 pt-4 pb-3.5 shadow-[inset_0_3px_0_var(--tint)]"
                  : "min-w-0 rounded-xl border border-line bg-panel px-4 pt-4 pb-3.5"
              }
              data-testid="carrier-card"
            >
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-tile bg-avatar font-display text-[15px] font-bold text-avatar-text"
                >
                  {c.name.slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-[15px]">{c.name}</strong>
                  <span className="block text-[12px] text-muted">
                    {used ? t("used") : t("notUsed")}
                  </span>
                </span>
              </div>
              {lines.length ? (
                <dl className="m-0 mt-2.5">
                  {lines.map((l) => (
                    <div key={l.k} className="border-b border-line2 py-2">
                      <div className="flex justify-between gap-2 text-[12.5px]">
                        <dt className="text-muted">{l.k}</dt>
                        <dd className="m-0 font-bold">{l.v}</dd>
                      </div>
                      <span
                        aria-hidden
                        className="mt-[5px] block h-1 overflow-hidden rounded-full bg-line2"
                      >
                        <span
                          className="block h-full rounded-full bg-(--tint)"
                          style={{ width: `${l.bar}%` }}
                        />
                      </span>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="m-0 mt-3 text-[12.5px] text-muted">{t("notEnough")}</p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="m-0 mx-0.5 mt-2.5 text-[12.5px] leading-normal text-faint">{t("note")}</p>
    </section>
  );
}
