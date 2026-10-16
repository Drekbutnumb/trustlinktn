"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect } from "react";

import { ProductPhoto } from "@/components/brand";
import { Button, Icon, WindowBackdrop } from "@/components/ui";
import { formatDinars, totalOf } from "@/lib/money";

import type { Card } from "../api";
import styles from "../market.module.css";
import { COMPARE_MAX } from "../rules";
import type { Labels } from "./labels";
import { useLevelName } from "./StoreLine";

/** The rows of the table, in the drawing's order: facts side by side, nothing ranked. Adding a row
 * is adding a code here, its words in `market.compare.rows` and its value below. */
export const COMPARE_ROWS = [
  "price",
  "toCourier",
  "delivery",
  "store",
  "level",
  "asPictured",
  "sizes",
  "condition",
  "preparation",
] as const;
export type CompareRow = (typeof COMPARE_ROWS)[number];

/** The tray at the bottom while picking (up to three): thumbnails (a click takes one off),
 * "Vider", "Comparer". */
export function CompareTray({
  cards,
  onRemove,
  onClear,
  onOpen,
}: {
  cards: Card[];
  onRemove: (id: string) => void;
  onClear: () => void;
  onOpen: () => void;
}) {
  const t = useTranslations("market.compare");
  if (cards.length === 0) return null;
  return (
    <div className={styles.tray} role="region" aria-label={t("title")} data-testid="compare-tray">
      <span className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">{t("k")}</span>
      {cards.map((c) => (
        <button
          key={c.id}
          type="button"
          className={styles.trayThumb}
          onClick={() => onRemove(c.id)}
          title={t("remove", { name: c.name })}
          aria-label={t("remove", { name: c.name })}
        >
          <ProductPhoto
            url={c.photos[0]?.thumb_url ?? c.photos[0]?.url}
            seed={c.id + 0}
            category={c.category_code}
          />
        </button>
      ))}
      <span className="text-[12.5px] whitespace-nowrap text-muted max-[640px]:hidden">
        {t("hint", { n: cards.length, max: COMPARE_MAX })}
      </span>
      <Button variant="secondary" size="sm" onClick={onClear}>
        {t("clear")}
      </Button>
      <Button size="sm" disabled={cards.length < 2} onClick={onOpen} data-testid="compare-open">
        {t("open")}
      </Button>
    </div>
  );
}

/** The table: one column per product, one row per fact (`COMPARE_ROWS`), "Voir le produit". */
export function CompareTable({
  cards,
  labels,
  onClose,
  onOpen,
}: {
  cards: Card[];
  labels: Labels;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("market.compare");
  const locale = useLocale() as "fr" | "ar" | "en";
  const level = useLevelName();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const value = (row: CompareRow, c: Card): string => {
    const price = c.promo_price ?? c.price;
    switch (row) {
      case "price":
        return `${formatDinars(price, locale)} ${t("dt")}`;
      case "toCourier":
        if (!c.delivery) return t("noGov");
        if (!c.delivery.delivered) return t("notDelivered");
        return `${formatDinars(totalOf(price, c.delivery.fee) ?? price, locale)} ${t("dt")}`;
      case "delivery":
        return c.delivery?.delivered ? t("days", { n: c.delivery.delay_days ?? 0 }) : "—";
      case "store":
        return c.store.name;
      case "level":
        return level(c.store.tier) || "—";
      case "asPictured":
        return c.as_pictured?.available
          ? t("pictured", { yes: c.as_pictured.yes ?? 0, answered: c.as_pictured.answered ?? 0 })
          : t("noPictured");
      case "sizes": {
        const inStock = c.sizes.filter((s) => s.in_stock).map((s) => labels.value(s.axis, s.code));
        if (c.sizes.length === 0) return t("oneSize");
        return inStock.length ? inStock.join(" ") : t("soldOut");
      }
      case "condition":
        return labels.condition(c.condition_code);
      case "preparation":
        return c.terms.preparation.name[locale] ?? c.terms.preparation.name.fr;
    }
  };

  const grid = {
    gridTemplateColumns: `minmax(120px, 1fr) repeat(${cards.length}, minmax(0, 1.4fr))`,
  };
  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-center p-4"
      onClick={onClose}
      data-testid="compare-table"
    >
      <WindowBackdrop className="bg-mask/80" />
      <div
        role="dialog"
        aria-modal
        aria-label={t("title")}
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-full w-[min(980px,100%)] overflow-y-auto rounded-xl border border-line-hi bg-bg shadow-lg tl-win"
      >
        <div className="flex items-center gap-2.5 border-b border-line2 bg-panel px-4 py-3">
          <h2 className="m-0 font-display text-[17px]">{t("title")}</h2>
          <span className="text-[12.5px] text-muted">{t("sub")}</span>
          <span className="flex-1" />
          <button
            type="button"
            aria-label={t("close")}
            onClick={onClose}
            className="grid size-8 place-items-center rounded-md border border-line bg-transparent text-text"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="grid" style={grid}>
          <span />
          {cards.map((c) => (
            <div key={c.id} className="border-s border-line2 px-3 pt-3.5 pb-2.5">
              <span className="block aspect-[4/3] overflow-hidden rounded-md">
                <ProductPhoto
                  url={c.photos[0]?.thumb_url ?? c.photos[0]?.url}
                  seed={c.id + 0}
                  category={c.category_code}
                  className="size-full"
                />
              </span>
              <p className="m-0 mt-2 line-clamp-2 min-h-9 text-[14px] leading-[1.3] font-bold">
                {c.name}
              </p>
            </div>
          ))}
          {COMPARE_ROWS.map((row) => (
            <div key={row} className="contents">
              <span className="border-t border-line2 px-4 py-2.5 text-[12.5px] text-muted">
                {t(`rows.${row}`)}
              </span>
              {cards.map((c) => (
                <span
                  key={c.id}
                  className="border-s border-t border-line2 px-3 py-2.5 text-[13.5px] font-semibold"
                >
                  {value(row, c)}
                </span>
              ))}
            </div>
          ))}
          <span className="border-t border-line2" />
          {cards.map((c) => (
            <div key={c.id} className="border-s border-t border-line2 p-3">
              <Button variant="secondary" className="w-full" onClick={() => onOpen(c.id)}>
                {t("see")}
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
