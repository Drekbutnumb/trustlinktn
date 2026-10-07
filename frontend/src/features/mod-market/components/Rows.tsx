"use client";

import { useLocale, useTranslations } from "next-intl";

import { ProductPhoto } from "@/components/brand";
import { Chip, Mono } from "@/components/ui";
import { formatDinars } from "@/lib/money";

import type { MarketReport, ReviewItem } from "../api";
import { KIND_COLOR, QUIET_STATUSES, shownStatus } from "../data";
import { Age, StatusChip } from "./parts";
import { QueueRow } from "./Queue";
import { kindOf } from "./ReportCase";
import { useReasonLabel } from "./ReportsBlock";
import { useCatalogue } from "./useCatalogue";

const QUIET = new Set<string>(QUIET_STATUSES);

/** A reported product or comment in the queue: what, where, since when, why. */
export function ReportRow({
  item,
  active,
  cursor,
  history,
  now,
  onOpen,
}: {
  item: MarketReport;
  active: boolean;
  cursor: boolean;
  history: boolean;
  now: number;
  onOpen: () => void;
}) {
  const t = useTranslations("modMarket");
  const reason = useReasonLabel();
  const kind = kindOf(item);
  const top = item.reasons[0];
  return (
    <QueueRow
      color={KIND_COLOR[item.target_type]}
      active={active}
      cursor={cursor}
      onOpen={onOpen}
      testId="report-row"
    >
      <span className="flex items-center gap-2">
        <span className="shrink-0 font-mono text-[10.5px] font-bold tracking-[0.1em] text-(--rc) uppercase">
          {t(`kind.${kind}`)}
        </span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-muted">{item.store_name}</span>
        <Age at={history ? item.decided_at : item.first_reported_at} now={now} />
      </span>
      <span
        className={
          active
            ? "mt-1 line-clamp-2 text-[14px] font-bold"
            : "mt-1 line-clamp-2 text-[14px] font-semibold"
        }
      >
        {item.target_type === "pcomment"
          ? t("quote", { text: item.body ?? "" })
          : item.product_name}
      </span>
      {item.target_type === "pcomment" ? (
        <span className="mt-0.5 block truncate text-[12px] text-muted">
          {t("row.under", { name: item.product_name })}
        </span>
      ) : null}
      <span className="mt-2 flex flex-wrap items-center gap-1.5">
        <Chip variant="strong">{t("row.reports", { n: item.report_count })}</Chip>
        {top ? <Chip variant="neutral">{reason(top.code, top.label)}</Chip> : null}
        {item.reasons.length > 1 ? (
          <Chip variant="neutral">{t("row.more", { n: item.reasons.length - 1 })}</Chip>
        ) : null}
        {QUIET.has(item.status) ? null : <StatusChip status={shownStatus(item)} />}
        {!item.can_decide ? <Chip variant="warn">{t("row.own")}</Chip> : null}
      </span>
    </QueueRow>
  );
}

/** A product waiting for its first look: photo, name, store, price, since when. */
export function ReviewRow({
  item,
  active,
  cursor,
  now,
  onOpen,
}: {
  item: ReviewItem;
  active: boolean;
  cursor: boolean;
  now: number;
  onOpen: () => void;
}) {
  const t = useTranslations("modMarket");
  const locale = useLocale();
  const names = useCatalogue();
  const photo = item.photos[0];
  return (
    <QueueRow
      color={KIND_COLOR.review}
      active={active}
      cursor={cursor}
      onOpen={onOpen}
      testId="review-row"
    >
      <span className="grid grid-cols-[44px_minmax(0,1fr)] gap-3">
        <span className="size-11 overflow-hidden rounded-tile border border-line">
          <ProductPhoto
            url={photo?.thumb_url ?? photo?.url}
            seed={item.id}
            category={item.category_code}
            className="block size-full"
          />
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] font-bold tracking-[0.1em] text-(--rc) uppercase">
              {names.category(item.category_code)}
            </span>
            <Age at={item.submitted_at} now={now} />
          </span>
          <span className="mt-0.5 block truncate text-[14px] font-semibold">{item.name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-muted">
            <span className="truncate">{item.store.name ?? item.store.handle ?? ""}</span>
            {item.price ? (
              <Mono className="text-text-soft">
                {formatDinars(item.price, locale)} {t("product.dt")}
              </Mono>
            ) : null}
          </span>
          {item.review_note || names.sensitive(item.category_code) || item.photos.length === 0 ? (
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              {names.sensitive(item.category_code) ? (
                <Chip variant="warn">{t("row.sensitive")}</Chip>
              ) : null}
              {item.review_note ? <Chip variant="accent">{t("row.resent")}</Chip> : null}
              {item.photos.length === 0 ? <Chip variant="neutral">{t("row.noPhoto")}</Chip> : null}
            </span>
          ) : null}
        </span>
      </span>
    </QueueRow>
  );
}
