"use client";

import { useLocale, useTranslations } from "next-intl";

import { PriceTag } from "@/components/brand";
import { formatDinars } from "@/lib/money";
import { cn } from "@/lib/utils";

import type { PlacedOrder } from "../api";
import { modeKey, slipTo } from "../flow";
import { Dots, LevelDot, StoreLink } from "./frame";
import type { CheckoutCtx } from "./types";

export function Slip({
  c,
  placed,
  govName,
  storeTier,
}: {
  c: CheckoutCtx;
  placed: PlacedOrder | null;
  govName: string | null;
  storeTier: string | null;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const { group, view, form, value, dayWord } = c;
  const { mode, fee, total, expected, filled } = view;
  const to = slipTo(form, govName);
  return (
    <aside
      className="border-s border-dashed border-line-hi bg-panel p-5 max-[860px]:border-s-0 max-[860px]:border-t"
      aria-label={t("slip.k")}
      data-testid="order-slip"
    >
      <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-red uppercase">
        {t("slip.k")}
      </p>
      <p className="m-0 font-mono text-[14px] font-bold">
        {placed ? placed.reference : t("slip.number")}
      </p>
      <dl className="m-0 mt-4 grid grid-cols-[52px_minmax(0,1fr)] gap-x-3 gap-y-3 text-[13px]">
        <dt className="font-mono text-[11px] text-muted uppercase">{t("slip.from")}</dt>
        <dd className="m-0 flex items-center gap-1.5 font-bold">
          <StoreLink store={group.store} />
          <LevelDot tier={storeTier} />
        </dd>
        <dt className="font-mono text-[11px] text-muted uppercase">{t("slip.to")}</dt>
        <dd className="m-0">
          {to ? (
            <>
              <strong className="block">{to.recipient}</strong>
              <span className="text-muted">{to.place}</span>
            </>
          ) : (
            <Dots />
          )}
        </dd>
        <dt className="font-mono text-[11px] text-muted uppercase">{t("slip.what")}</dt>
        <dd className="m-0">
          {group.lines.map((l) => (
            <span key={l.id} className="flex justify-between gap-2">
              <span>
                {l.quantity} × {l.product.name}
                <span className="block text-[11.5px] text-muted">
                  {Object.entries(l.options ?? {})
                    .map(([a, v]) => value(a, String(v)))
                    .join(", ")}
                </span>
              </span>
              <span className="font-mono">{formatDinars(l.line_total, locale)}</span>
            </span>
          ))}
        </dd>
        <dt className="font-mono text-[11px] text-muted uppercase">{t("slip.when")}</dt>
        <dd className="m-0">
          {mode ? (
            <>
              <strong className="block">
                {expected ? t("slip.arrives", { day: dayWord }) : t(`modes.${modeKey(mode)}.title`)}
              </strong>
              <span className="text-muted">
                {t(`modes.${modeKey(mode)}.title`)}
                {fee !== null ? ` · ${formatDinars(fee, locale)} ${t("dt")}` : ""}
              </span>
            </>
          ) : (
            <Dots />
          )}
        </dd>
      </dl>
      <div className="mt-5 flex items-center gap-3 border-t border-line2 pt-3">
        <span className="min-w-0 flex-1 text-[12px] text-muted">
          <span className="block font-mono text-[11px] tracking-[0.1em] uppercase">
            {t("slip.toCourier")}
          </span>
          {fee !== null
            ? t("slip.split", {
                sub: formatDinars(group.subtotal, locale),
                fee: formatDinars(fee, locale),
              })
            : null}
        </span>
        <PriceTag amount={total !== null ? formatDinars(total, locale) : "—"} unit={t("dt")} />
      </div>
      <div className="mt-3 flex items-center gap-2 text-[11.5px] text-muted">
        <span>{t("slip.filled", { n: filled })}</span>
        <span className="flex-1" />
        <span>{t("slip.nothingNow")}</span>
      </div>
      <div className="mt-1 grid grid-cols-4 gap-1" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn("h-1 rounded-full", i < filled ? "bg-text" : "bg-line")} />
        ))}
      </div>
      <div
        className={cn(
          "mt-5 grid h-16 place-items-center rounded-md border border-dashed font-mono text-[11px] tracking-[0.12em] uppercase",
          placed ? "rotate-[-4deg] border-green text-green" : "border-line text-muted",
        )}
        data-testid="order-stamp"
      >
        {placed ? t("slip.stamp") : t("slip.stampEmpty")}
      </div>
    </aside>
  );
}
