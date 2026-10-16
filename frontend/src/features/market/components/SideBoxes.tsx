"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
import { dashboardHref, orderHref, ROUTES, storeOrderHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getOpenOrder, getTodo, type OpenOrder, type Todo } from "../api";
import { JOURNEY, journeyDone } from "../rules";

const K = "m-0 font-mono text-[11px] tracking-[0.12em] text-red-text uppercase";

/**
 * "Votre commande" on the Marché's right column (drawing home-desktop, Marché v3): the latest order
 * on its way as four steps (passée, confirmée, remise au livreur, chez vous), a link to it and to
 * "Mes commandes". Nothing when no order is on its way.
 */
export function OrderBox() {
  const t = useTranslations("market.order");
  const locale = useLocale();
  const format = useFormatter();
  const [order, setOrder] = useState<OpenOrder | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getOpenOrder(c.signal).then(setOrder, () => undefined);
    return () => c.abort();
  }, []);
  if (!order) return null;
  const done = journeyDone(order.status, order.delivered);
  const day = order.expected_on
    ? format.dateTime(new Date(`${order.expected_on.slice(0, 10)}T12:00:00`), { weekday: "long" })
    : null;
  return (
    <section
      aria-labelledby="od-title"
      className="rounded-xl border border-line bg-panel px-3.5 pt-3 pb-2.5"
      data-testid="market-order"
    >
      <div className="flex items-center gap-2.5">
        <h2 id="od-title" className={K}>
          {t("k")}
        </h2>
        <span className="flex-1" />
        <span className="font-mono text-[10.5px] text-muted">#{order.reference}</span>
      </div>
      <p className="m-0 mt-2 font-display text-[17px] font-bold">
        {done >= 4 ? t("arrived") : day ? t("arrives", { day }) : t("onTheWay")}
      </p>
      <p className="m-0 mt-0.5 truncate text-[12.5px] text-muted">
        {t("line", {
          product: order.lines_summary.first_name ?? order.items[0]?.name ?? "",
          store: order.store.name,
          total: formatDinars(order.total, locale),
        })}
      </p>
      <ol
        className="relative m-0 mt-3.5 flex list-none p-0"
        aria-label={t("journeyAria", { done, total: JOURNEY.length })}
      >
        {JOURNEY.map((step, i) => (
          <li key={step} className="relative flex flex-1 flex-col items-center gap-1.5">
            {i > 0 ? (
              <span
                aria-hidden
                className={cn(
                  "absolute end-1/2 top-[11px] h-0.5 w-full rounded-full",
                  i < done ? "bg-text" : "bg-line",
                )}
              />
            ) : null}
            <span
              className={cn(
                "relative grid size-6 place-items-center rounded-full border text-[11px]",
                i < done ? "border-text bg-text text-bg" : "border-line-hi bg-panel text-muted",
                i === done - 1 && done < JOURNEY.length && "border-red bg-panel text-red-text",
              )}
            >
              {i < done - 1 || done === JOURNEY.length ? (
                <Icon name="check" size={11} strokeWidth={3} />
              ) : (
                i + 1
              )}
            </span>
            <span
              className={cn(
                "text-center text-[10.5px] leading-tight",
                i < done ? "text-text" : "text-muted",
              )}
            >
              {t(`steps.${step}`)}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex items-center gap-2 text-[12.5px]">
        <Link href={orderHref(order.id)} className="font-bold text-text">
          {t("follow")}
        </Link>
        <span className="flex-1" />
        <Link href={ROUTES.orders} className="text-muted no-underline">
          {t("all")} ›
        </Link>
      </div>
    </section>
  );
}

/** The kinds of "À vous" a store sees on the Marché (orders and its store); the rest is on its
 * home and in "Ma boutique". */
const STORE_KINDS = [
  "order_confirm",
  "orders_to_ship",
  "rating_unanswered",
  "photo_elsewhere",
] as const;
type StoreKind = (typeof STORE_KINDS)[number];

/** Where each kind goes when it has no order of its own: a tab of "Ma boutique". */
const KIND_TAB: Record<StoreKind, Parameters<typeof dashboardHref>[0]> = {
  order_confirm: "orders",
  orders_to_ship: "orders",
  rating_unanswered: "reputation",
  photo_elsewhere: "today",
};

/**
 * A store on the Marché (decision "Marché v4"): its own small "À vous" (`GET /me/todo`, orders and
 * store items only) and the way to its dashboard. No numbers or analysis here.
 */
export function StoreTodoBox() {
  const t = useTranslations("market.todo");
  const [todo, setTodo] = useState<Todo | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getTodo(c.signal).then(setTodo, () => undefined);
    return () => c.abort();
  }, []);
  if (!todo) return null;
  const items = todo.items.filter((x): x is typeof x & { kind: StoreKind } =>
    (STORE_KINDS as readonly string[]).includes(x.kind),
  );
  return (
    <section
      aria-labelledby="pr-title"
      className="rounded-xl border border-line bg-panel px-3.5 pt-3 pb-2 shadow-[inset_3px_0_0_var(--red)]"
      data-testid="market-todo"
    >
      <div className="flex items-center gap-2.5">
        <h2 id="pr-title" className={K}>
          {t("k", { n: items.length })}
        </h2>
        <span className="flex-1" />
        <Link href={dashboardHref("today")} className="text-[12.5px] font-bold text-text">
          {t("dashboard")}
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="m-0 mt-2 pb-1 text-[12.5px] text-muted">{t("empty")}</p>
      ) : (
        <ul className="m-0 mt-1.5 flex list-none flex-col p-0">
          {items.slice(0, 5).map((x, i) => (
            <li
              key={`${x.kind}-${x.order_id ?? x.rating_id ?? i}`}
              className="border-t border-line2 py-2 first:border-t-0"
            >
              <Link
                href={x.order_id ? storeOrderHref(x.order_id) : dashboardHref(KIND_TAB[x.kind])}
                className="block text-[13px] text-text no-underline"
              >
                <strong className="block">{t(`kinds.${x.kind}`, { n: x.count ?? 1 })}</strong>
                {x.order_reference ? (
                  <span className="font-mono text-[11px] text-muted">#{x.order_reference}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
