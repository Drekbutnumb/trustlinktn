"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { PriceTag as Tag, ProductPhoto } from "@/components/brand";
import { Icon } from "@/components/ui";
import { formatDinars, totalOf } from "@/lib/money";

import { saveProduct, type Card } from "../api";
import styles from "../market.module.css";
import { isDrop, montage } from "../rules";
import type { Labels } from "./labels";

export interface CardProps {
  card: Card;
  labels: Labels;
  signedIn: boolean;
  /** Opens the product window (photo index, or the thread). */
  onOpen: (id: string, focus?: "thread") => void;
  ago: (at: string) => string;
}

/** The price on its tag: "89 DT", the promotion's price when there is one. */
export function PriceTag({
  price,
  promo,
  className,
  size,
}: {
  price: string;
  promo?: string | null;
  className?: string;
  size?: "sm" | "md";
}) {
  const locale = useLocale();
  const t = useTranslations("market");
  const amount = formatDinars(promo ?? price, locale);
  return (
    <Tag
      amount={amount}
      unit={t("dt")}
      label={t("priceAria", { price: amount })}
      size={size}
      className={className}
    />
  );
}

function SaveButton({ id, saved, signedIn }: { id: string; saved: boolean; signedIn: boolean }) {
  const t = useTranslations("market");
  const [on, setOn] = useState(saved);
  if (!signedIn) return null;
  return (
    <button
      type="button"
      className={styles.save}
      aria-pressed={on}
      aria-label={on ? t("saved") : t("save")}
      onClick={async () => {
        setOn(!on);
        await saveProduct(id, !on).catch(() => setOn(on));
      }}
    >
      <Icon name="bookmark" size={16} />
    </button>
  );
}

/** A card of the feed (drawing: the montage, the store on glass, the facts under it). */
export function FeedCard({ card, labels, signedIn, onOpen, ago }: CardProps) {
  const t = useTranslations("market");
  const locale = useLocale();
  const format = useFormatter();
  const m = montage(card.photos, card.photos.length);
  const photos = [m.big, ...m.small].filter(Boolean);
  const total = card.delivery?.delivered
    ? totalOf(card.promo_price ?? card.price, card.delivery.fee)
    : null;
  return (
    <article className={styles.card} aria-label={card.name} data-testid="market-card">
      <div className={styles.photos} data-count={Math.max(1, photos.length)}>
        {(photos.length ? photos : [null]).map((p, i) => (
          <button
            key={p?.id ?? "none"}
            type="button"
            className={styles.photoButton}
            onClick={() => onOpen(card.id)}
            aria-label={
              i === 0 ? t("open", { name: card.name }) : t("photoN", { n: i + 1, name: card.name })
            }
          >
            <ProductPhoto
              url={p?.url ?? null}
              seed={card.id + i}
              dim={card.sold_out}
              category={card.category_code}
            />
            {i === photos.length - 1 && m.more > 0 ? (
              <span className={styles.more}>+{m.more}</span>
            ) : null}
          </button>
        ))}
        <span className={styles.glass}>
          <span className={styles.glassMark}>{initials(card.store.name)}</span>
          <span className="truncate">{card.store.name}</span>
        </span>
        <SaveButton id={card.id} saved={card.viewer.saved} signedIn={signedIn} />
        <div className={styles.over}>
          <small>
            {card.published_at ? ago(card.published_at) : ""} ·{" "}
            {labels.category(card.category_code)}
          </small>
          <strong>{card.name}</strong>
        </div>
        <PriceTag price={card.price} promo={card.promo_price} className={styles.tagOnPhoto} />
      </div>
      <div className="flex flex-col gap-2.5 px-4 py-3.5">
        {card.sold_out ? (
          <p className="m-0 text-[13px] font-bold text-muted">{t("soldOut")}</p>
        ) : null}
        {isDrop(card.price_drop) ? (
          <p className="m-0 inline-flex w-fit items-center gap-1 rounded-xs border border-ok-line px-2 py-0.5 font-mono text-[12px] text-green">
            ↓{" "}
            {t("drop", {
              from: formatDinars(card.price_drop.from, locale),
              to: formatDinars(card.price_drop.to, locale),
              date: format.dateTime(new Date(card.price_drop.at), {
                day: "2-digit",
                month: "2-digit",
              }),
            })}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {card.colours.map((c) => (
            <span
              key={c.code}
              className={styles.dot}
              style={{ background: c.hex ?? undefined }}
              title={labels.value("colour", c.code)}
              aria-label={labels.value("colour", c.code)}
            />
          ))}
          {card.sizes.map((s) => (
            <span key={`${s.axis}-${s.code}`} className={styles.size} data-out={!s.in_stock}>
              {labels.value(s.axis, s.code)}
            </span>
          ))}
          <span className="flex-1" />
          {total !== null && card.delivery ? (
            <span className="font-mono text-[12.5px] text-text-soft" data-testid="card-total">
              {t("total", {
                price: formatDinars(card.promo_price ?? card.price, locale),
                fee: formatDinars(card.delivery.fee, locale),
                total: formatDinars(total, locale),
              })}
            </span>
          ) : card.delivery && !card.delivery.delivered ? (
            <span className="text-[12.5px] text-muted">{t("notDelivered")}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2 border-t border-line2 pt-2.5">
          <button
            type="button"
            onClick={() => onOpen(card.id, "thread")}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-transparent px-3 text-[13px] font-bold text-text"
          >
            <Icon name="message" size={14} /> {t("ask")}
          </button>
          <span className="flex-1" />
          <span className="font-mono text-[12px] text-muted">
            {t("comments", { n: card.comments })}
          </span>
        </div>
      </div>
    </article>
  );
}

/** A card of the grid: the same size for every product (user), the photo square. */
export function GridCard({ card, labels, onOpen }: CardProps) {
  return (
    <button
      type="button"
      className={styles.gridCard}
      onClick={() => onOpen(card.id)}
      data-testid="market-card"
      aria-label={card.name}
    >
      <span className={styles.gridPhoto}>
        <ProductPhoto
          url={card.photos[0]?.thumb_url ?? card.photos[0]?.url}
          seed={card.id + 0}
          dim={card.sold_out}
        />
        <PriceTag price={card.price} promo={card.promo_price} className={styles.tagOnPhoto} />
      </span>
      <span className="flex flex-col gap-1 px-3 py-2.5">
        <strong className="line-clamp-2 text-[14px] leading-[1.3]">{card.name}</strong>
        <span className="text-[12px] text-muted">
          {card.store.name} · {labels.category(card.category_code)}
        </span>
      </span>
    </button>
  );
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}
