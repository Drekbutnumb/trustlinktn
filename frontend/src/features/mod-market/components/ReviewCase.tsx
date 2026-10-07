"use client";

import { useLocale, useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";

import { PriceTag } from "@/components/brand";
import { Chip, Icon } from "@/components/ui";
import { formatDinars } from "@/lib/money";

import type { ReviewItem } from "../api";
import { KIND_COLOR } from "../data";
import { Age, CopyId, LABEL, Section, When, useNow } from "./parts";
import { PhotoGallery } from "./PhotoGallery";
import { ReviewStore } from "./StoreCard";
import { useCatalogue } from "./useCatalogue";

/**
 * A product of a sensitive category waiting for its first publication (or a new one after a
 * refusal), opened: its photos and their facts, the sheet as the store wrote it, the store with its
 * tier, the earlier refusal, what the Marché never sells. The decision bar comes from the part.
 */
export function ReviewCase({ item, bar }: { item: ReviewItem; bar: ReactNode }) {
  const t = useTranslations("modMarket");
  const locale = useLocale();
  const now = useNow();
  const names = useCatalogue();
  const price = item.price ? formatDinars(item.price, locale) : null;
  return (
    <article
      className="@container flex min-w-0 flex-col gap-4"
      style={{ "--kc": KIND_COLOR.review } as CSSProperties}
      data-testid="review-case"
      aria-labelledby="review-title"
    >
      <header className="relative overflow-hidden rounded-xl border border-line bg-panel px-5 py-4">
        <span aria-hidden className="absolute inset-y-0 start-0 w-[3px] bg-(--kc)" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10.5px] font-bold tracking-[0.12em] text-(--kc) uppercase">
            {t("kind.review")}
          </span>
          <span className={LABEL}>· {names.category(item.category_code)}</span>
          <span className="flex-1" />
          <CopyId id={item.id} />
        </div>
        <h2
          id="review-title"
          className="m-0 mt-1.5 font-display text-[22px] leading-[1.25] font-bold"
        >
          {item.name}
        </h2>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {price ? (
            <PriceTag
              amount={price}
              unit={t("product.dt")}
              label={t("product.priceAria", { price })}
              size="sm"
            />
          ) : null}
          {names.sensitive(item.category_code) ? (
            <Chip variant="warn" size="md">
              {t("row.sensitive")}
            </Chip>
          ) : null}
          {item.review_note ? (
            <Chip variant="accent" size="md">
              {t("row.resent")}
            </Chip>
          ) : null}
          {item.release_at ? (
            <Chip variant="strong" size="md">
              {t("review.release")} <When at={item.release_at} />
            </Chip>
          ) : null}
        </div>
        <dl className="m-0 mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[12.5px]">
          <dt className="text-muted">{t("review.submitted")}</dt>
          <dd className="m-0 flex flex-wrap items-center gap-2">
            <When at={item.submitted_at} />
            <Age at={item.submitted_at} now={now} />
          </dd>
        </dl>
      </header>

      {item.review_note ? (
        <p
          className="m-0 flex items-start gap-2 rounded-lg border border-acc-line bg-acc-bg px-4 py-3 text-[13px] text-text"
          data-testid="review-previous"
        >
          <Icon name="returns" size={15} className="mt-0.5 shrink-0 text-red-text" />
          <span>
            <strong>{t("review.previous")}</strong> {t("quote", { text: item.review_note })}
          </span>
        </p>
      ) : null}

      <Section title={t("review.sheet")} testId="review-sheet">
        <div className="grid gap-4 @md:grid-cols-[200px_minmax(0,1fr)]">
          <PhotoGallery photos={item.photos} seed={item.id} category={item.category_code} />
          <div className="flex min-w-0 flex-col gap-3">
            <dl className="m-0 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 text-[12.5px]">
              <Line label={t("review.category")} value={names.category(item.category_code)} />
              {item.type_code ? (
                <Line
                  label={t("review.type")}
                  value={names.type(item.type_code) ?? item.type_code}
                />
              ) : null}
              <Line label={t("review.condition")} value={names.condition(item.condition_code)} />
              {item.warranty_months ? (
                <Line
                  label={t("review.warranty")}
                  value={
                    t("product.warranty", { n: item.warranty_months }) +
                    (item.warranty_by ? ` · ${item.warranty_by}` : "")
                  }
                />
              ) : null}
              <Line label={t("review.stock")} value={String(item.stock_total)} />
              <Line label={t("review.photos")} value={String(item.photos.length)} />
              {[...item.facts, ...item.extra_lines].map((f, i) => (
                <Line key={i} label={f.label} value={f.value} />
              ))}
            </dl>
            {item.description ? (
              <p className="m-0 border-t border-line2 pt-2.5 text-[13px] leading-relaxed whitespace-pre-line text-text-soft">
                {item.description}
              </p>
            ) : (
              <p className="m-0 text-[13px] text-muted">{t("review.noDescription")}</p>
            )}
            {item.hashtags.length ? (
              <p className="m-0 flex flex-wrap gap-1.5">
                {item.hashtags.map((h) => (
                  <Chip key={h} variant="neutral">
                    #{h}
                  </Chip>
                ))}
              </p>
            ) : null}
          </div>
        </div>
      </Section>

      <div className="grid gap-4 @3xl:grid-cols-2">
        <Section title={t("review.store")} testId="review-store">
          <ReviewStore store={item.store} />
        </Section>
        <Section title={t("review.forbidden")} testId="review-forbidden">
          <p className="m-0 mb-2 text-[12.5px] text-muted">{t("review.forbiddenText")}</p>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {names.forbidden.map((f) => (
              <li key={f}>
                <Chip variant="neutral" size="md">
                  {f}
                </Chip>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      {bar}
    </article>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="m-0 text-text">{value}</dd>
    </>
  );
}
