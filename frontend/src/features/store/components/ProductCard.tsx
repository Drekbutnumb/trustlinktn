"use client";

import { useLocale, useTranslations } from "next-intl";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { label } from "../rules";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : null);

/** One product as the Marché shows it (photo, price tag, name, category, how many ordered). */
export function ProductCard({
  p,
  size = "md",
  badge,
  pinned,
  onPin,
  names,
  actions,
}: {
  p: Any;
  /** Category names by code (the page's categories: {fr, ar, en}). */
  names?: Record<string, unknown>;
  size?: "md" | "lg" | "row" | "wide" | "post";
  badge?: string | null;
  pinned?: boolean;
  onPin?: () => void;
  /** The owner's tools under the card ("Modifier", "Publier", who waits for it). */
  actions?: React.ReactNode;
}) {
  const t = useTranslations("store");
  const locale = useLocale();
  const photo = obj(Array.isArray(p.photos) ? p.photos[0] : p.photo);
  const price = p.promo_price ?? p.price;
  const ordered = num(p.ordered_count) ?? num(p.orders_count);
  const category = label(names?.[str(p.category_code) || str(obj(p.category).code)], locale);
  const href = `${ROUTES.market}?p=${str(p.id)}`;
  return (
    <article
      className={cn(
        "relative flex overflow-hidden rounded-xl border border-line bg-panel transition-[border-color,transform] duration-normal hover:-translate-y-px hover:border-line-hi motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        size === "row"
          ? "flex-row items-center gap-3 p-2.5"
          : size === "wide" || size === "post"
            ? "flex-row flex-wrap"
            : "flex-col",
      )}
      data-testid="store-product"
    >
      <Link
        href={href}
        className={cn(
          "relative block overflow-hidden",
          size === "lg"
            ? "aspect-[4/5]"
            : size === "row"
              ? "size-14 shrink-0 rounded-md"
              : size === "wide"
                ? "aspect-square w-[46%] shrink-0"
                : size === "post"
                  ? "aspect-[4/5] w-[104px] shrink-0"
                  : "aspect-square",
        )}
        aria-label={t("openProduct", { name: str(p.name) })}
      >
        <ProductPhoto
          url={str(photo.thumb_url) || str(photo.url) || null}
          seed={str(p.id)}
          category={str(p.category_code) || str(obj(p.category).code) || null}
          dim={p.sold_out === true}
          className="size-full"
        />
        {badge ? (
          <span className="absolute start-2.5 top-2.5 rounded-sm border border-line-hi bg-bg/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.08em] uppercase">
            {badge}
          </span>
        ) : null}
        {size !== "row" && price != null ? (
          <PriceTag
            amount={formatDinars(price as string | number, locale)}
            unit={t("dt")}
            size="sm"
            className="absolute start-0 bottom-3"
          />
        ) : null}
      </Link>
      <div
        className={cn(
          "min-w-0",
          size === "row" ? "flex-1" : size === "wide" || size === "post" ? "flex-1 p-3.5" : "p-3",
        )}
      >
        {/* a wide card has the room for the whole name; a small tile keeps one line */}
        <Link
          href={href}
          className={cn(
            "block text-[14.5px] font-bold text-text no-underline",
            size === "wide" || size === "post" ? "line-clamp-3 leading-[1.35]" : "truncate",
          )}
        >
          <bdi>{str(p.name)}</bdi>
        </Link>
        <p className="m-0 truncate text-[12px] text-muted">
          {category}
          {ordered ? ` · ${t("ordered", { n: ordered })}` : ""}
        </p>
      </div>
      {size === "row" && price != null ? (
        <PriceTag
          amount={formatDinars(price as string | number, locale)}
          unit={t("dt")}
          size="sm"
        />
      ) : null}
      {actions ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-1.5",
            size === "row" ? "shrink-0" : "w-full px-3 pb-3",
          )}
          data-testid="store-product-tools"
        >
          {actions}
        </div>
      ) : null}
      {onPin ? (
        <button
          type="button"
          aria-pressed={!!pinned}
          onClick={onPin}
          className={cn(
            "absolute end-2 top-2 h-7 rounded-sm border px-2 text-[11px] font-bold",
            pinned ? "border-text bg-text text-bg" : "border-line-hi bg-bg/80 text-text",
          )}
          data-testid="store-pin"
        >
          {t(pinned ? "display.pinned" : "display.pin")}
        </button>
      ) : null}
    </article>
  );
}
