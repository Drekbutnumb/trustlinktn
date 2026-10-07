"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";

import { Chip, Icon } from "@/components/ui";
import { moderationHref, productHref } from "@/lib/routes";

import type { MarketReport } from "../api";
import { KIND_COLOR, shownStatus, statusNoteOf } from "../data";
import { Age, CaseLink, CopyId, LABEL, Section, StatusChip, When, useNow } from "./parts";
import { ProductPreview } from "./ProductPreview";
import { AuthorBlock, ReportsBlock, useReasonLabel } from "./ReportsBlock";
import { ThreadContext } from "./ThreadContext";

/** The kind of a reported item: a product, or a comment / a question under one. */
export function kindOf(
  item: Pick<MarketReport, "target_type" | "kind">,
): "product" | "comment" | "question" {
  if (item.target_type === "product") return "product";
  return item.kind === "question" ? "question" : "comment";
}

/**
 * One reported item of the Marché, opened: what it is and how long it waits, the comment and the
 * exchange around it, the product as buyers see it, every report, the account behind it. The
 * decision bar comes from the part (`bar`), sticky at the bottom of the case.
 */
export function ReportCase({ item, bar }: { item: MarketReport; bar: ReactNode }) {
  const t = useTranslations("modMarket");
  const now = useNow();
  const reason = useReasonLabel();
  const kind = kindOf(item);
  const comment = item.target_type === "pcomment";
  const open = item.reports.some((r) => r.status === "open");
  const note = comment ? statusNoteOf(item) : null;
  return (
    <article
      className="@container flex min-w-0 flex-col gap-4"
      style={{ "--kc": KIND_COLOR[item.target_type] } as CSSProperties}
      data-testid="report-case"
      aria-labelledby="case-title"
    >
      <header className="relative overflow-hidden rounded-xl border border-line bg-panel px-5 py-4">
        <span aria-hidden className="absolute inset-y-0 start-0 w-[3px] bg-(--kc)" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10.5px] font-bold tracking-[0.12em] text-(--kc) uppercase">
            {t(`kind.${kind}`)}
          </span>
          <span className={LABEL}>· {item.store_name}</span>
          <span className="flex-1" />
          <CopyId id={item.target_id} />
        </div>
        <h2
          id="case-title"
          className="m-0 mt-1.5 font-display text-[22px] leading-[1.25] font-bold"
        >
          {comment ? t("case.commentOn", { name: item.product_name }) : item.product_name}
        </h2>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <StatusChip status={shownStatus(item)} size="md" />
          <Chip variant="strong" size="md">
            {t("row.reports", { n: item.report_count })}
          </Chip>
          {item.reasons.slice(0, 3).map((r) => (
            <Chip key={r.code} variant="neutral" size="md">
              {reason(r.code, r.label)} · {r.count}
            </Chip>
          ))}
        </div>
        <dl className="m-0 mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[12.5px] @xl:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
          <dt className="text-muted">{t("case.first")}</dt>
          <dd className="m-0 flex flex-wrap items-center gap-2">
            <When at={item.first_reported_at} />
            {open ? <Age at={item.first_reported_at} now={now} /> : null}
          </dd>
          <dt className="text-muted">{t("case.last")}</dt>
          <dd className="m-0">
            <When at={item.last_reported_at} />
          </dd>
          {item.decided_at ? (
            <>
              <dt className="text-muted">{t("case.decided")}</dt>
              <dd className="m-0">
                <When at={item.decided_at} />
              </dd>
            </>
          ) : null}
          <dt className="text-muted">{t("case.product")}</dt>
          <dd className="m-0">
            <CopyId id={item.product_id} />
          </dd>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <CaseLink href={productHref(item.product_id)} icon="tag">
            {t("case.toProduct")}
          </CaseLink>
          {item.author ? (
            <CaseLink href={moderationHref("users", item.author.user_id)} icon="user">
              {item.target_type === "product" ? t("case.toOwner") : t("case.toAuthor")}
            </CaseLink>
          ) : null}
        </div>
        {!item.can_decide ? (
          <p
            className="m-0 mt-3 flex items-start gap-2 rounded-md bg-warn-bg px-3 py-2 text-[13px] text-warn-text"
            data-testid="case-own"
          >
            <Icon name="info" size={14} className="mt-0.5 shrink-0" />
            {t("case.own")}
          </p>
        ) : null}
      </header>

      {comment ? (
        <Section
          title={t(`case.body.${kind === "question" ? "question" : "comment"}`)}
          testId="case-body"
        >
          {item.body ? (
            <blockquote className="m-0 border-s-[3px] border-(--kc) ps-3 text-[15px] leading-relaxed whitespace-pre-line">
              {item.body}
            </blockquote>
          ) : (
            <p className="m-0 text-[13px] text-muted">{t("case.noBody")}</p>
          )}
          {note ? (
            <p className="m-0 mt-2.5 text-[12.5px] text-muted" data-testid="case-status-note">
              {t(`case.statusNote.${note}`)}
            </p>
          ) : null}
        </Section>
      ) : null}

      {comment ? <ThreadContext productId={item.product_id} commentId={item.target_id} /> : null}

      <ProductPreview
        productId={item.product_id}
        name={item.product_name}
        storeName={item.store_name}
      />

      {comment ? null : <ThreadContext productId={item.product_id} />}

      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <ReportsBlock item={item} />
        <AuthorBlock item={item} />
      </div>

      {bar}
    </article>
  );
}
