"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { formatDinars } from "@/lib/money";
import { checkoutHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getBasket, removeBasketLine, type Basket } from "../api";
import type { Labels } from "./labels";

/**
 * The basket (decision "The basket, and the ordering page in its own tab"): grouped by store, each
 * store with its total for the delivery person and its own "Commander chez <boutique>" (one store =
 * one order; the ordering page opens in a new tab). Only the first store's button is filled red.
 */
export function BasketPanel({
  governorate,
  labels,
  onClose,
  onChange,
}: {
  governorate: string | null;
  labels: Labels;
  onClose: () => void;
  onChange: (count: number) => void;
}) {
  const t = useTranslations("market.basket");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const [basket, setBasket] = useState<Basket | null>(null);

  useEffect(() => {
    const c = new AbortController();
    getBasket(governorate, c.signal).then(
      (b) => {
        setBasket(b);
        onChange(b.count);
      },
      () => undefined,
    );
    return () => c.abort();
  }, [governorate, onChange]);

  const reload = () =>
    getBasket(governorate).then((b) => {
      setBasket(b);
      onChange(b.count);
    });

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-mask/60" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal
        aria-label={t("title")}
        data-testid="basket-panel"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-[min(440px,100%)] flex-col border-s border-line-hi bg-bg"
      >
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          <strong className="font-display text-[18px]">{t("title")}</strong>
          <span className="font-mono text-[12px] text-muted">{basket?.count ?? 0}</span>
          <span className="flex-1" />
          <button
            type="button"
            aria-label={t("close")}
            onClick={onClose}
            className="grid size-8 place-items-center rounded-md border border-line bg-transparent text-text"
          >
            <Icon name="close" size={14} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {!basket ? null : basket.groups.length === 0 ? (
            <p className="m-0 text-[13.5px] text-muted" data-testid="basket-empty">
              {t("empty")}
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {basket.groups.map((g, gi) => (
                <section
                  key={g.store.profile_id}
                  className="rounded-lg border border-line bg-panel p-3"
                >
                  <h3 className="m-0 mb-2 text-[14px]">{g.store.name}</h3>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {g.lines.map((l) => (
                      <li key={l.id} className="flex gap-2.5">
                        <span className="size-12 shrink-0 overflow-hidden rounded-md">
                          <ProductPhoto
                            url={l.product.photo?.thumb_url}
                            seed={l.product.id}
                            category={l.product.category_code}
                            className="size-full"
                          />
                        </span>
                        <span className="min-w-0 flex-1 text-[12.5px]">
                          <strong className="block truncate text-[13px]">{l.product.name}</strong>
                          {!l.product.available ? (
                            <span className="block font-bold text-muted" data-testid="basket-gone">
                              {t("gone")}
                            </span>
                          ) : null}
                          <span
                            className={l.missing_options.length ? "text-warn-text" : "text-muted"}
                          >
                            {l.missing_options.length
                              ? t("toChoose", {
                                  list: l.missing_options.map((a) => labels.axis(a)).join(", "),
                                })
                              : Object.entries(l.options ?? {})
                                  .map(([a, v]) => labels.value(a, String(v)))
                                  .join(", ")}
                            {" · "}× {l.quantity}
                          </span>
                        </span>
                        <span className="text-end">
                          <span className="block font-mono text-[12.5px]">
                            {formatDinars(l.line_total, locale)}
                          </span>
                          <button
                            type="button"
                            className="border-0 bg-transparent p-0 text-[12px] font-bold text-muted underline"
                            onClick={async () => {
                              await removeBasketLine(l.id).catch(() => undefined);
                              await reload();
                            }}
                          >
                            {t("remove")}
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex items-center gap-2 border-t border-line2 pt-2">
                    <span className="min-w-0 flex-1 text-[12px] text-muted">
                      {g.delivery
                        ? g.delivery.delivered
                          ? t("toCourier")
                          : t("notDelivered")
                        : t("pickGov")}
                    </span>
                    <PriceTag
                      amount={formatDinars(g.delivery?.total ?? g.subtotal, locale)}
                      unit={t("dt")}
                      size="sm"
                    />
                  </div>
                  {g.blocked === "first_order_pending" ? (
                    <p className="m-0 mt-2 text-[12px] text-warn-text">{t("firstOrder")}</p>
                  ) : g.blocked === "store_paused" || g.blocked === "store_closed" ? (
                    // a paused or closed store: its products stay in the basket, nobody can order
                    <p
                      className="m-0 mt-2 text-[12px] text-warn-text"
                      data-testid="basket-store-off"
                    >
                      {errors(g.blocked)}
                    </p>
                  ) : null}
                  <Button
                    className={cn("mt-2 w-full", gi > 0 && "bg-transparent")}
                    variant={gi === 0 ? undefined : "secondary"}
                    disabled={
                      g.blocked === "first_order_pending" ||
                      g.blocked === "store_paused" ||
                      g.blocked === "store_closed"
                    }
                    onClick={() =>
                      window.open(checkoutHref(g.store.profile_id), "_blank", "noopener")
                    }
                    data-testid="basket-order"
                  >
                    {t("orderAt", { store: g.store.name })}
                  </Button>
                </section>
              ))}
              <p className="m-0 text-[12px] text-muted">{t("note")}</p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
