"use client";

import { useTranslations } from "next-intl";

import { Avatar, Chip } from "@/components/ui";
import { useLookupWords } from "@/lib/lookups";
import { moderationHref } from "@/lib/routes";

import type { MarketReport } from "../api";
import { initials, REPORT_REASONS, REPORT_SOURCES, shares } from "../data";
import { CaseLink, LABEL, Section, StatusChip, When } from "./parts";

type Reason = MarketReport["reasons"][number];

/** A report reason in the reader's language (a code the app doesn't know shows the database's
 * word in the reader's language, else the API's label). */
export function useReasonLabel(): (code: string, label?: string) => string {
  const t = useTranslations("modMarket.reasons");
  const lookups = useLookupWords();
  return (code, label) =>
    (REPORT_REASONS as readonly string[]).includes(code)
      ? t(code as (typeof REPORT_REASONS)[number])
      : lookups.named("reportReasons", code, label);
}

/**
 * Every report on the content (any state, oldest first, as the API sends them): the reasons with
 * their share, then each report with its note and, once decided, when and with which words. The
 * people who reported are never shown (the API doesn't give them).
 */
export function ReportsBlock({ item }: { item: MarketReport }) {
  const t = useTranslations("modMarket");
  const reason = useReasonLabel();
  const share = shares(item.reasons);
  const open = item.reports.filter((r) => r.status === "open").length;
  return (
    <Section
      title={t("reports.title")}
      count={item.reports.length}
      testId="case-reports"
      aside={open ? <Chip variant="warn">{t("reports.open", { n: open })}</Chip> : null}
    >
      {item.reasons.length ? (
        <ul className="m-0 mb-3.5 flex list-none flex-col gap-1.5 p-0" data-testid="case-reasons">
          {item.reasons.map((r: Reason, i) => (
            <li
              key={r.code}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 text-[13px]"
            >
              <span className="truncate">{reason(r.code, r.label)}</span>
              <span className="font-mono text-[12px] font-bold">{r.count}</span>
              <span className="col-span-2 mt-1 h-[5px] overflow-hidden rounded-bar bg-panel2">
                <span
                  className="block h-full rounded-bar bg-(--tint)"
                  style={{ width: `${Math.round((share[i] ?? 0) * 100)}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <ol className="m-0 flex list-none flex-col p-0">
        {item.reports.map((r) => (
          <li
            key={r.id}
            className="relative border-s border-line-hi ps-4 pb-3.5 last:pb-0"
            data-testid="case-report"
          >
            <span
              aria-hidden
              className="absolute -start-[4px] top-1 size-[7px] rounded-full bg-(--tint)"
            />
            <p className="m-0 flex flex-wrap items-center gap-2 text-[12.5px]">
              <When at={r.created_at} />
              <strong className="text-text">{reason(r.reason)}</strong>
              <Chip variant={r.source === "ai" ? "strong" : "neutral"}>
                {(REPORT_SOURCES as readonly string[]).includes(r.source)
                  ? t(`reports.source.${r.source}` as "reports.source.user")
                  : r.source}
              </Chip>
              <StatusChip status={r.status} />
            </p>
            {r.note ? (
              <p className="m-0 mt-1 text-[13px] leading-relaxed text-text-soft">
                {t("quote", { text: r.note })}
              </p>
            ) : null}
            {r.decided_at ? (
              <p className="m-0 mt-1 text-[12px] text-muted">
                {t("reports.decided")} <When at={r.decided_at} />
                {r.decision_note ? <> · {t("quote", { text: r.decision_note })}</> : null}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="m-0 mt-3 text-[12px] text-muted">{t("reports.private")}</p>
    </Section>
  );
}

/** The account behind the content (a comment's author, a product's owner): facts, never a number. */
export function AuthorBlock({ item }: { item: MarketReport }) {
  const t = useTranslations("modMarket.author");
  const a = item.author;
  return (
    <Section
      title={item.target_type === "product" ? t("owner") : t("title")}
      testId="case-author"
      aside={
        a ? (
          <CaseLink href={moderationHref("users", a.user_id)} icon="user" testId="case-author-link">
            {t("open")}
          </CaseLink>
        ) : null
      }
    >
      {a ? (
        <div className="flex items-start gap-3">
          <Avatar size="md">{initials(a.display_name)}</Avatar>
          <div className="min-w-0 flex-1">
            <p className="m-0 flex flex-wrap items-center gap-2">
              <strong className="text-[14.5px]">{a.display_name}</strong>
              <StatusChip status={a.status} />
            </p>
            <p className="m-0 mt-1 text-[12.5px] text-muted">
              <span className={LABEL}>{t("joined")}</span> <When at={a.joined_at} />
            </p>
            <p className="m-0 mt-2 text-[12px] text-muted">{t("noPhone")}</p>
          </div>
        </div>
      ) : (
        <p className="m-0 text-[13px] text-muted">{t("none")}</p>
      )}
    </Section>
  );
}
