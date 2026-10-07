"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { PriceTag } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
import { disputeHref, orderHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { showBusinessPhone, storeReference, type StorePage } from "../api";
import { DAYS } from "../data";
import { label } from "../rules";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const list = (v: unknown) => (Array.isArray(v) ? (v as Any[]) : []);
const GOV_KEY = "tl_market_gov";

/**
 * The side cards (drawing store-desktop): "Vous et cette boutique" (your own orders and disputes
 * with it: you only), the delivery to your governorate, the shop with its hours and Maps, what
 * people ask most, returns, the store's hashtags.
 */
export function StoreSide({ page, onInfos }: { page: StorePage; onInfos: () => void }) {
  const t = useTranslations("store.side");
  const locale = useLocale();
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const p = page as unknown as Any;
  const you = obj(obj(p.viewer).you_and_store);
  const delivery = obj(p.delivery);
  const zones = list(delivery.governorates);
  // the governorates' names (the page gives the zones by code)
  const [govNames, setGovNames] = useState<Record<string, unknown>>({});
  useEffect(() => {
    const c = new AbortController();
    storeReference(c.signal).then(
      (r) =>
        setGovNames(
          Object.fromEntries(list((r as Any).governorates).map((g) => [str(g.code), g.name])),
        ),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  const [gov, setGov] = useState<string>(() => {
    try {
      return window.localStorage.getItem(GOV_KEY) ?? str(zones[0]?.code);
    } catch {
      return str(zones[0]?.code);
    }
  });
  const zone = zones.find((z) => str(z.code) === gov) ?? null;
  const shop = obj(p.shop);
  const days = obj(obj(shop.hours).days);
  const faq = list(p.faq);
  const returns = obj(p.returns);
  const orders = list(obj(you.orders).items);
  const disputes = list(obj(you.disputes).items);
  return (
    <aside className="flex flex-col gap-4" data-testid="store-side">
      {orders.length || disputes.length ? (
        <Card
          k={t("you.k")}
          extra={
            <span className="inline-flex items-center gap-1 text-[11px] text-muted">
              <Icon name="eyeOff" size={11} />
              {t("you.onlyYou")}
            </span>
          }
        >
          <strong className="block font-display text-[16px]">
            {t("you.count", { n: num(obj(you.orders).count) || orders.length })}
          </strong>
          <ul className="m-0 mt-2 list-none p-0">
            {orders.slice(0, 3).map((o) => (
              <li
                key={str(o.id)}
                className="flex items-center gap-2 border-t border-line2 py-1.5 first:border-t-0"
              >
                <Link
                  href={orderHref(str(o.id))}
                  className="min-w-0 flex-1 truncate text-[13px] font-bold text-text no-underline"
                >
                  {str(o.reference)}
                </Link>
                <span className="rounded-sm border border-line px-1.5 text-[11px] font-bold">
                  {str(obj(o.status_name)[locale]) || str(o.status)}
                </span>
              </li>
            ))}
            {disputes.slice(0, 2).map((d) => (
              <li key={str(d.id)} className="flex items-center gap-2 border-t border-line2 py-1.5">
                <Link
                  href={disputeHref(str(d.id))}
                  className="min-w-0 flex-1 truncate text-[13px] font-bold text-text no-underline"
                >
                  {str(d.title)}
                </Link>
                <span className="rounded-sm border border-warn-text px-1.5 text-[11px] font-bold text-warn-text">
                  {t("you.dispute")}
                </span>
              </li>
            ))}
          </ul>
          <Link
            href={ROUTES.orders}
            className="mt-2 inline-block text-[12.5px] font-bold text-text"
          >
            {t("you.all")} ›
          </Link>
        </Card>
      ) : null}

      {zones.length ? (
        <Card k={t("delivery.k")}>
          <div className="flex items-center gap-3">
            <label className="flex-1">
              <span className="sr-only">{t("delivery.gov")}</span>
              <select
                value={gov}
                onChange={(e) => {
                  setGov(e.target.value);
                  try {
                    window.localStorage.setItem(GOV_KEY, e.target.value);
                  } catch {
                    // per-device convenience only
                  }
                }}
                className="h-9 w-full rounded-md border border-line bg-input px-2 text-[13.5px] font-bold text-text"
              >
                {zones.map((z) => (
                  <option key={str(z.code)} value={str(z.code)}>
                    {label(govNames[str(z.code)], locale) || str(z.code)}
                  </option>
                ))}
              </select>
            </label>
            {zone ? (
              <PriceTag
                amount={formatDinars(zone.fee as number, locale)}
                unit={t("dt")}
                size="sm"
              />
            ) : null}
          </div>
          {zone ? (
            <p className="m-0 mt-2 text-[12.5px] text-muted">
              {t("delivery.delay", { n: num(zone.delay_days) })} {t("delivery.payCourier")}
            </p>
          ) : (
            <p className="m-0 mt-2 text-[12.5px] text-warn-text">{t("delivery.notServed")}</p>
          )}
        </Card>
      ) : null}

      {str(p.business_phone) ? (
        // shown only when the store chose "sans clic" (ACC-8): its business number, never a person's
        <Card k={t("number.k")}>
          <a
            href={`tel:${str(p.business_phone).replace(/\s+/g, "")}`}
            className="font-mono text-[15px] font-bold text-text no-underline"
            data-testid="store-business-phone"
            dir="ltr"
          >
            {str(p.business_phone)}
          </a>
          <p className="m-0 mt-1 text-[12px] text-muted">{t("number.sub")}</p>
        </Card>
      ) : str(p.slug) ? (
        <ShowNumber slug={str(p.slug)} />
      ) : null}

      {str(shop.address) ? (
        <Card
          k={t("shop.k")}
          extra={
            shop.open_now != null ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 text-[11px] font-bold",
                  shop.open_now ? "text-green" : "text-muted",
                )}
              >
                <i
                  className={cn("size-1.5 rounded-full", shop.open_now ? "bg-green" : "bg-line-hi")}
                />
                {t(shop.open_now ? "shop.open" : "shop.closed")}
              </span>
            ) : null
          }
        >
          <strong className="block text-[14px]">{str(shop.address)}</strong>
          <div className="mt-2 flex gap-1" aria-label={t("shop.hours")}>
            {DAYS.map((d) => {
              const slots = Array.isArray(days[d]) ? (days[d] as string[][]) : [];
              const h = slots.map((x) => x.join("–")).join(", ");
              return (
                <span
                  key={d}
                  title={h || t("shop.closedDay")}
                  className={cn(
                    "grid size-7 place-items-center rounded-sm border font-mono text-[10.5px] font-bold",
                    h ? "border-line-hi text-text" : "border-line text-faint",
                  )}
                >
                  {t(`days.${d}`)}
                </span>
              );
            })}
          </div>
          {str(shop.maps_url) ? (
            <a
              href={str(shop.maps_url)}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-sm border border-line px-3 text-[12.5px] font-bold text-text no-underline"
            >
              <Icon name="mapPin" size={13} />
              {t("shop.maps")}
            </a>
          ) : null}
          <p className="m-0 mt-2 text-[11px] text-faint">{t("shop.declared")}</p>
        </Card>
      ) : null}

      {faq.length ? (
        <Card k={t("faq.k")}>
          {faq.slice(0, 3).map((f, i) => (
            <details key={i} className="border-t border-line2 py-2 first:border-t-0">
              <summary className="cursor-pointer text-[13px] font-bold">{str(f.q)}</summary>
              <p className="m-0 mt-1 text-[12.5px] text-muted">{str(f.a)}</p>
            </details>
          ))}
          <button
            type="button"
            onClick={onInfos}
            className="mt-1 border-0 bg-transparent p-0 text-[12.5px] font-bold text-text"
          >
            {t("faq.all")} ›
          </button>
        </Card>
      ) : null}

      {label(returns.name, locale) ? (
        <Card k={t("returns.k")}>
          <span className="inline-flex -rotate-2 rounded-sm border-2 border-green px-2 py-0.5 font-mono text-[11px] font-bold tracking-[0.1em] text-green uppercase">
            {label(returns.name, locale)}
          </span>
          {label(returns.text, locale) ? (
            <p className="m-0 mt-2 text-[12.5px] text-muted">{label(returns.text, locale)}</p>
          ) : null}
        </Card>
      ) : null}

      {obj(p.facts).last_active_at ? (
        <p className="m-0 px-1 text-[11.5px] text-faint">
          {t("lastActive", {
            when: format.relativeTime(new Date(str(obj(p.facts).last_active_at)), now),
          })}
        </p>
      ) : null}
    </aside>
  );
}

function Card({
  k,
  extra,
  children,
}: {
  k: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-line bg-panel p-4">
      <div className="mb-2 flex items-center gap-2">
        <p className="m-0 flex-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {k}
        </p>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** "Afficher le numéro" (open question 54): the store's business number on a click, logged and
 * rate-limited; never a person's number. */
function ShowNumber({ slug }: { slug: string }) {
  const t = useTranslations("store.side.number");
  const [phone, setPhone] = useState<string | null | "none">(null);
  if (phone === "none") return null;
  return (
    <Card k={t("k")}>
      {phone ? (
        <a
          href={`tel:${phone.replace(/\s+/g, "")}`}
          className="font-mono text-[15px] font-bold text-text no-underline"
          data-testid="store-business-phone"
          dir="ltr"
        >
          {phone}
        </a>
      ) : (
        <button
          type="button"
          onClick={() =>
            void showBusinessPhone(slug).then(
              (out) => setPhone(out.phone),
              () => setPhone("none"),
            )
          }
          className="h-9 rounded-md border border-line-hi bg-transparent px-3 text-[13px] font-bold text-text"
          data-testid="store-show-phone"
        >
          {t("show")}
        </button>
      )}
      <p className="m-0 mt-1 text-[12px] text-muted">{t("logged")}</p>
    </Card>
  );
}
