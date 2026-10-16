"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { PriceTag as Tag, ProductPhoto } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { formatDinars, totalOf } from "@/lib/money";
import { dashboardHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { saveProduct, setAlert, type Card } from "../api";
import styles from "../market.module.css";
import { isDrop, montage } from "../rules";
import { AsPicturedMeter } from "./AsPictured";
import { CardMenu } from "./CardMenu";
import type { Labels } from "./labels";
import { initialsOf, LevelDot, StoreName, VerifiedTick } from "./StoreLine";

export interface CardProps {
  card: Card;
  labels: Labels;
  signedIn: boolean;
  /** Opens the product window (photo index, or the thread). */
  onOpen: (id: string, focus?: "thread") => void;
  ago: (at: string) => string;
  /** "Comparer" (the grid): this card is picked, and the toggle. */
  compare?: { on: boolean; toggle: () => void };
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

/** The card's main action (drawing): "Commander" (the window, to choose and order), "Me prévenir
 * quand il revient" for a sold-out product, "Modifier" for the store's own one. */
function MainAction({
  card,
  signedIn,
  onOpen,
  compact = false,
}: {
  card: Card;
  signedIn: boolean;
  onOpen: (id: string) => void;
  compact?: boolean;
}) {
  const t = useTranslations("market.cta");
  const [alert, setAlertOn] = useState(card.viewer.alert);
  const cls = cn(
    "inline-flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-md border-0 bg-red px-4 text-[13.5px] font-bold text-on-red no-underline",
    compact && "flex-1 truncate px-2 text-[13px]",
  );
  if (card.viewer.is_owner)
    return (
      <Link href={dashboardHref("products")} className={cls} data-testid="card-main">
        {t("edit")}
      </Link>
    );
  if (card.sold_out && signedIn)
    return (
      <button
        type="button"
        aria-pressed={alert}
        className={cls}
        data-testid="card-main"
        onClick={async () => {
          setAlertOn(!alert);
          await setAlert(card.id, !alert).catch(() => setAlertOn(alert));
        }}
      >
        <Icon name="bell" size={14} />
        {alert ? t("notified") : compact ? t("notifyShort") : t("notify")}
      </button>
    );
  return (
    <button type="button" className={cls} onClick={() => onOpen(card.id)} data-testid="card-main">
      {card.sold_out ? t("soldOut") : t("order")}
    </button>
  );
}

/** "@nadia a commandé · reçue le 21/09 : « … »": the first words of someone who received it. */
function FirstWords({ card, onOpen }: { card: Card; onOpen: () => void }) {
  const t = useTranslations("market");
  const format = useFormatter();
  const w = card.first_words;
  if (!w) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="-mx-2 flex w-[calc(100%+16px)] items-center gap-2.5 rounded-md border-0 bg-transparent p-2 text-start text-text hover:bg-panel2/50"
      data-testid="first-words"
    >
      <span
        aria-hidden
        className="grid size-[26px] shrink-0 place-items-center rounded-full border border-line bg-input font-display text-[10px] font-bold"
      >
        {initialsOf(w.author)}
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px]">
        <strong>@{w.author.replace(/^@/, "")}</strong>{" "}
        <span className="text-green">
          {w.received_on
            ? t("firstWordsOn", {
                date: format.dateTime(new Date(`${w.received_on}T12:00:00`), {
                  day: "2-digit",
                  month: "2-digit",
                }),
              })
            : t("firstWords")}
        </span>{" "}
        <span className="text-muted">« {w.text} »</span>
      </span>
    </button>
  );
}

/** A card of the feed (drawing: the montage, the store on glass, the facts under it). */
export function FeedCard({ card, labels, signedIn, onOpen, ago }: CardProps) {
  const t = useTranslations("market");
  const locale = useLocale();
  const format = useFormatter();
  const [reported, setReported] = useState(false);
  const m = montage(card.photos, card.photos.length);
  const photos = [m.big, ...m.small].filter(Boolean);
  const total = card.delivery?.delivered
    ? totalOf(card.promo_price ?? card.price, card.delivery.fee)
    : null;
  const own = card.viewer.is_owner;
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
        <span className={styles.glassRow}>
          <span className={styles.glass}>
            <span className={styles.glassMark}>{initialsOf(card.store.name)}</span>
            <StoreName store={card.store} />
            <VerifiedTick kind={card.store.verification_kind} />
            <LevelDot tier={card.store.tier} />
          </span>
          {own ? <span className={styles.flag}>{t("cta.own")}</span> : null}
          {card.originals ? (
            <span
              className={styles.chipOnPhoto}
              title={t("originalsTitle")}
              data-testid="card-originals"
            >
              <Icon name="image" size={12} strokeWidth={2.4} /> {t("originals")}
            </span>
          ) : null}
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
      <div className="flex flex-col gap-2.5 px-4 pt-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <AsPicturedMeter data={card.as_pictured} />
          <span className="flex-1" />
          {isDrop(card.price_drop) ? (
            <span className="inline-flex w-fit items-center gap-1 rounded-xs border border-ok-line px-2 py-0.5 font-mono text-[12px] text-green">
              ↓{" "}
              {t("drop", {
                from: formatDinars(card.price_drop.from, locale),
                to: formatDinars(card.price_drop.to, locale),
                date: format.dateTime(new Date(card.price_drop.at), {
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            </span>
          ) : null}
        </div>
        {card.sold_out ? (
          <p className="m-0 text-[13px] font-bold text-muted">{t("soldOut")}</p>
        ) : null}
        {card.excerpt ? (
          <p
            dir="auto"
            className="m-0 text-[14.5px] leading-[1.55] text-text-soft"
            data-testid="card-excerpt"
          >
            {card.excerpt}{" "}
            <button
              type="button"
              onClick={() => onOpen(card.id)}
              className="border-0 bg-transparent p-0 text-[13px] font-bold text-text underline underline-offset-[3px]"
            >
              {t("excerptMore")}
            </button>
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
        {reported ? (
          <p className="m-0 text-[12.5px] text-muted" role="status">
            {t("report.done")}
          </p>
        ) : null}
        <FirstWords card={card} onOpen={() => onOpen(card.id, "thread")} />
      </div>
      <div className="mt-2.5 flex items-center gap-2 border-t border-line2 px-4 py-2.5">
        <MainAction card={card} signedIn={signedIn} onOpen={onOpen} />
        <button
          type="button"
          onClick={() => onOpen(card.id, "thread")}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-transparent px-3 text-[13px] font-bold text-text"
        >
          <Icon name="message" size={14} /> {own ? t("askOwn") : t("ask")}
        </button>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => onOpen(card.id, "thread")}
          className="border-0 bg-transparent px-1 font-mono text-[12px] text-muted"
        >
          {t("comments", { n: card.comments })}
        </button>
        <CardMenu
          productId={card.id}
          store={card.store}
          signedIn={signedIn}
          own={own}
          onReported={() => setReported(true)}
        />
      </div>
    </article>
  );
}

/** A card of the grid: the same size for every product (user), the photo square; "Commander" and
 * the question slide up over the photo on hover or focus; the compare toggle sits on the photo. */
export function GridCard({ card, labels, signedIn, onOpen, compare }: CardProps) {
  const t = useTranslations("market");
  const locale = useLocale();
  const [reported, setReported] = useState(false);
  const total = card.delivery?.delivered
    ? totalOf(card.promo_price ?? card.price, card.delivery.fee)
    : null;
  const ap = card.as_pictured;
  return (
    <article className={styles.gridCard} aria-label={card.name} data-testid="market-card">
      <span className={styles.gridPhoto}>
        <button
          type="button"
          className={styles.gridOpen}
          onClick={() => onOpen(card.id)}
          aria-label={t("open", { name: card.name })}
        >
          <ProductPhoto
            url={card.photos[0]?.thumb_url ?? card.photos[0]?.url}
            seed={card.id + 0}
            dim={card.sold_out}
            category={card.category_code}
          />
        </button>
        <PriceTag price={card.price} promo={card.promo_price} className={styles.tagOnPhoto} />
        <SaveButton id={card.id} saved={card.viewer.saved} signedIn={signedIn} />
        {compare ? (
          <button
            type="button"
            aria-pressed={compare.on}
            aria-label={compare.on ? t("compare.untoggle") : t("compare.toggle")}
            title={compare.on ? t("compare.untoggle") : t("compare.toggle")}
            onClick={compare.toggle}
            className={styles.compareToggle}
            data-testid="compare-toggle"
          >
            <Icon name="cycle" size={16} />
          </button>
        ) : null}
        {card.viewer.is_owner || card.sold_out ? (
          <span className={cn(styles.flag, styles.gridFlag)}>
            {card.viewer.is_owner ? t("cta.own") : t("soldOut")}
          </span>
        ) : null}
        <span className={styles.gridBar}>
          <MainAction card={card} signedIn={signedIn} onOpen={onOpen} compact />
          <button
            type="button"
            onClick={() => onOpen(card.id, "thread")}
            aria-label={t("ask")}
            title={t("ask")}
            className={styles.gridAsk}
          >
            <Icon name="message" size={15} />
          </button>
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-1.5 px-3 py-2.5">
        <strong className="line-clamp-2 min-h-[2.6em] text-[14px] leading-[1.3]">
          {card.name}
        </strong>
        {total !== null ? (
          <span className="font-mono text-[11px] text-muted">
            {t("totalShort", { total: formatDinars(total, locale) })}
          </span>
        ) : null}
        <span className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden
            className="grid size-[22px] shrink-0 place-items-center rounded-sm bg-panel2 font-display text-[8.5px] font-bold"
          >
            {initialsOf(card.store.name)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[12.5px] font-bold">
              <StoreName store={card.store} />
              <LevelDot tier={card.store.tier} />
            </span>
            <span className="block truncate text-[11.5px] text-muted">
              {ap?.available
                ? t("pictured.short", { yes: ap.yes ?? 0, answered: ap.answered ?? 0 })
                : t("pictured.shortNone")}{" "}
              · {labels.category(card.category_code)}
            </span>
          </span>
          <CardMenu
            productId={card.id}
            store={card.store}
            signedIn={signedIn}
            own={card.viewer.is_owner}
            onReported={() => setReported(true)}
          />
        </span>
        {reported ? (
          <span className="text-[12px] text-muted" role="status">
            {t("report.doneShort")}
          </span>
        ) : null}
      </span>
    </article>
  );
}

/** Kept for the window and the strip: the store's two-letter mark. */
export const initials = initialsOf;
