"use client";

import { useLocale, useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import type { components, Tier } from "@/lib/api";
import { formatDinars } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";

import { PriceTag } from "./PriceTag";
import { ProductPhoto } from "./ProductPhoto";

type Shared = components["schemas"]["SharedProductOut"];

const productHref = (id: string, focus?: "thread") =>
  `${ROUTES.market}?p=${id}${focus ? `&focus=${focus}` : ""}`;

/**
 * A product shared in a community post (drawing home-desktop, "pc-big" and "pc-mini"): a big card
 * with its photo, or a mini line. Today's price and stock (the card is read when the post is read);
 * "achat vérifié" when the writer bought it here; a product no longer for sale says so.
 */
export function SharedProduct({ shared }: { shared: Shared }) {
  const t = useTranslations("common.product");
  const tiers = useTranslations("tiers");
  const locale = useLocale();
  const card = shared.card;
  if (!shared.available || !card) {
    return (
      <p
        className="m-0 mt-3 rounded-strip border border-dashed border-line-hi px-4 py-3 text-[13px] text-muted"
        data-testid="shared-product-gone"
      >
        {t("gone")}
      </p>
    );
  }
  const tier = card.store.tier as Tier;
  const level = tiers(`${tier}.label` as "resolved.label");
  const dot = (
    <span
      aria-hidden
      className="size-[7px] shrink-0 rounded-full"
      style={{ background: `var(${tierLook(tier).color})` }}
    />
  );
  const price = formatDinars(card.promo_price ?? card.price, locale);
  const ship = card.delivery
    ? card.delivery.delivered
      ? card.delivery.delay_days != null
        ? t("ship", {
            fee: formatDinars(card.delivery.fee ?? "0", locale),
            days: card.delivery.delay_days,
          })
        : t("shipFee", { fee: formatDinars(card.delivery.fee ?? "0", locale) })
      : t("notHere")
    : "";
  const ini = card.store.name.slice(0, 2).toUpperCase();

  if (shared.shape === "mini") {
    return (
      <div
        className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-strip border border-line-hi bg-input motion-safe:transition-transform motion-safe:hover:-translate-y-px"
        data-testid="shared-product"
        data-shape="mini"
      >
        <Link
          href={productHref(card.id)}
          className="flex min-w-0 items-center gap-3 py-2 ps-2 pe-3 text-text no-underline"
        >
          <span className="relative size-[58px] shrink-0 overflow-hidden rounded-md">
            <ProductPhoto
              url={card.photos[0]?.url ?? null}
              seed={card.id}
              category={card.category_code}
            />
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block truncate text-[14.5px]">{card.name}</strong>
            <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted">
              <strong className="text-text">{card.store.name}</strong>
              {dot}
              <span className="truncate">{level}</span>
            </span>
            <span className="mt-0.5 block truncate font-mono text-[11px] text-faint">{ship}</span>
          </span>
        </Link>
        <div className="flex flex-col items-end justify-center gap-1.5 border-s-[1.5px] border-dashed border-line-hi py-2 ps-3.5 pe-3">
          <PriceTag amount={price} unit={t("dt")} size="sm" />
          {shared.verified_purchase ? (
            <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-green">
              <Icon name="check" size={11} strokeWidth={3} />
              {t("verified")}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  const more = Math.max(0, card.photos.length - 1);
  return (
    <div
      className="relative mt-3 overflow-hidden rounded-xl border border-line-hi bg-panel"
      data-testid="shared-product"
      data-shape="big"
    >
      <Link
        href={productHref(card.id)}
        aria-label={t("open", { name: card.name })}
        className="relative block aspect-[16/9] overflow-hidden"
      >
        <ProductPhoto
          url={card.photos[0]?.url ?? null}
          seed={card.id}
          dim={card.sold_out}
          category={card.category_code}
        />
        <span className="absolute start-3 top-3 inline-flex h-[26px] items-center gap-1.5 rounded-full bg-[rgba(10,12,16,.5)] ps-1 pe-2.5 text-[12px] font-bold text-white backdrop-blur-[6px]">
          <span className="grid size-[18px] place-items-center rounded-full bg-white/20 font-mono text-[9px]">
            {ini}
          </span>
          {card.store.name}
        </span>
        {shared.verified_purchase ? (
          <span className="absolute end-3 top-3 inline-flex h-[22px] items-center gap-1 rounded-md bg-[rgba(10,12,16,.5)] px-2 font-mono text-[10.5px] font-bold tracking-[0.08em] text-white uppercase backdrop-blur-[6px]">
            <Icon name="check" size={11} strokeWidth={3.2} />
            {t("verified")}
          </span>
        ) : null}
        <span className="absolute start-3 bottom-3 flex items-center gap-2">
          <PriceTag amount={price} unit={t("dt")} />
          {card.promo_price ? (
            <span className="font-mono text-[12px] text-white/90 line-through">
              {formatDinars(card.price, locale)}
            </span>
          ) : null}
        </span>
        {more > 0 ? (
          <span className="absolute end-3 bottom-3 inline-flex h-[22px] items-center rounded-md bg-[rgba(10,12,16,.5)] px-2 font-mono text-[10.5px] font-bold text-white backdrop-blur-[6px]">
            {t("morePhotos", { n: more })}
          </span>
        ) : null}
      </Link>
      <div className="px-3.5 py-3">
        <Link
          href={productHref(card.id)}
          className="block truncate text-[16px] font-bold text-text no-underline"
        >
          {card.name}
        </Link>
        <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted">
          {dot}
          <span className="truncate">{level}</span>
        </div>
        {card.sizes.length || card.colours.length ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {card.colours.slice(0, 6).map((c) => (
              <span
                key={c.code}
                aria-label={c.code}
                className="size-3.5 rounded-full border border-line-hi"
                style={{ background: c.hex ?? undefined }}
              />
            ))}
            {card.sizes.slice(0, 8).map((s) => (
              <span
                key={`${s.axis}-${s.code}`}
                className={`inline-flex h-6 items-center rounded-md border border-line px-2 font-mono text-[11px] uppercase ${s.in_stock ? "" : "text-faint line-through"}`}
              >
                {s.code}
              </span>
            ))}
          </div>
        ) : null}
        {ship ? <p className="m-0 mt-2 font-mono text-[12px] text-muted">{ship}</p> : null}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Link
            href={productHref(card.id)}
            className="inline-flex h-9 items-center rounded-md bg-red px-4 font-display text-[13.5px] font-bold text-on-red no-underline"
          >
            {card.sold_out ? t("see") : t("order")}
          </Link>
          <Link
            href={productHref(card.id, "thread")}
            className="inline-flex h-9 items-center rounded-md border border-line-hi px-3 text-[13px] font-bold text-text no-underline"
          >
            {t("ask")}
          </Link>
          <span className="flex-1" />
          <span className="text-[12px] text-faint">{t("today")}</span>
        </div>
      </div>
    </div>
  );
}
