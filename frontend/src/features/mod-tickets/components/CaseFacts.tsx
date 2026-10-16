"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Avatar, Chip, DataRow, Icon, Mono, type IconName } from "@/components/ui";
import { Link } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { moderationHref, profileHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { StatusRef, Ticket, TicketRow } from "../api";
import {
  FACT_SECTIONS,
  nameIn,
  PERSON_STATUSES,
  REPORT_REASONS,
  REPORT_STATUSES,
  safeHttp,
  targetLook,
  wordOr,
  type FactSection,
} from "../data";
import { HistoryFacts, IdFacts, RelatedFacts, TimingFacts } from "./FactsMore";
import { CARD, CopyButton, Fact, LABEL, OUTLINE_CHIP, PersonLink } from "./parts";

export interface FactsProps {
  ticket: Ticket;
  statuses: readonly StatusRef[];
  queue: readonly TicketRow[];
  onOpen: (id: string) => void;
}

/** One component per part of the facts column (FACT_SECTIONS gives the order). */
const PARTS: Record<FactSection, (p: FactsProps) => ReactNode> = {
  author: AuthorFacts,
  about: AboutFacts,
  report: ReportFacts,
  timing: TimingFacts,
  history: HistoryFacts,
  related: RelatedFacts,
  ids: IdFacts,
};

/**
 * The ticket's facts (the Messages page's context column): who wrote it, what it is about with
 * its links, the community report filed with it, the times, the status history, the other tickets
 * of the loaded queue around it, the ids to copy. Facts only.
 */
export function CaseFacts(props: FactsProps) {
  return (
    <div className="flex flex-col gap-3" data-testid="ticket-facts">
      {FACT_SECTIONS.map((s) => {
        const Part = PARTS[s];
        return <Part key={s} {...props} />;
      })}
    </div>
  );
}

/** A link row of the facts (the kit's action row). */
export function FactLink({
  href,
  icon,
  title,
  external,
  testId,
}: {
  href: string;
  icon: IconName;
  title: string;
  external?: boolean;
  testId?: string;
}) {
  return (
    <DataRow
      asChild
      variant="action"
      icon={<Icon name={icon} size={14} />}
      title={title}
      arrow
      className="min-h-10 py-1.5 text-[13px]"
    >
      {external ? (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow" data-testid={testId} />
      ) : (
        <Link href={href} data-testid={testId} />
      )}
    </DataRow>
  );
}

function AuthorFacts({ ticket }: FactsProps) {
  const t = useTranslations("modTickets.facts.author");
  const tp = useTranslations("modTickets.personStatuses");
  const format = useFormatter();
  const a = ticket.author;
  const known = a.status && (PERSON_STATUSES as readonly string[]).includes(a.status);
  return (
    <section className={CARD} data-testid="facts-author">
      <p className={LABEL}>{t("k")}</p>
      <div className="mt-2.5 flex items-center gap-2.5">
        <Avatar size="md">{a.nickname.slice(0, 1).toUpperCase()}</Avatar>
        <div className="min-w-0 flex-1">
          <p className="m-0 flex flex-wrap items-center gap-1.5 text-[14px]">
            <PersonLink person={a} />
            {a.status ? (
              <Chip
                variant="neutral"
                dot
                dotClassName={a.status === "active" ? "bg-green" : "bg-muted"}
                className={OUTLINE_CHIP}
              >
                {known ? tp(a.status as (typeof PERSON_STATUSES)[number]) : a.status}
              </Chip>
            ) : null}
          </p>
          {a.joined_at ? (
            <p className="m-0 text-[12px] text-muted">
              {t("since", {
                date: format.dateTime(new Date(a.joined_at), { month: "long", year: "numeric" }),
              })}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-3 grid gap-1.5">
        <FactLink
          href={moderationHref("users", a.user_id)}
          icon="user"
          title={t("account")}
          testId="facts-author-account"
        />
        <FactLink href={profileHref(a.nickname)} icon="eye" title={t("profile")} />
      </div>
    </section>
  );
}

function AboutFacts({ ticket }: FactsProps) {
  const t = useTranslations("modTickets.facts.about");
  const tt = useTranslations("modTickets.targetTypes");
  const locale = useLocale();
  const target = ticket.target;
  const look = targetLook(target?.type ?? ticket.target_type);
  const pasted = ticket.target_url;
  const pastedHref = safeHttp(pasted);
  const typeName = look ? tt(look.type) : (target?.type ?? ticket.target_type ?? null);
  return (
    <section className={CARD} data-testid="facts-about">
      <p className={LABEL}>{t("k")}</p>
      <div className="mt-2">
        <Fact k={t("subject")}>{nameIn(ticket.subject_name, locale) || ticket.subject}</Fact>
        <Fact k={t("reason")}>{nameIn(ticket.reason_name, locale) || ticket.reason}</Fact>
        <Fact k={t("target")}>
          {target || typeName ? (
            <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
              {look ? <Icon name={look.icon} size={13} className="text-muted" /> : null}
              <span className="text-muted">{typeName}</span>
            </span>
          ) : (
            <span className="text-muted">{t("none")}</span>
          )}
        </Fact>
      </div>
      {target?.label ? (
        <p
          className={cn(
            "m-0 mt-1 rounded-md border border-line2 bg-input px-3 py-2 text-[13px] leading-snug [overflow-wrap:anywhere]",
            !target.exists && "text-muted line-through",
          )}
          dir="auto"
          data-testid="facts-target-label"
        >
          {target.label}
        </p>
      ) : null}
      {target && !target.exists ? (
        <Chip variant="neutral" dot dotClassName="bg-muted" className={cn(OUTLINE_CHIP, "mt-2")}>
          {t("gone")}
        </Chip>
      ) : null}
      <div className="mt-2.5 grid gap-1.5">
        {target?.link && target.exists ? (
          <FactLink
            href={target.link}
            icon={look?.icon ?? "link"}
            title={t("open")}
            testId="facts-target-link"
          />
        ) : null}
        {look?.staff && target?.id ? (
          <FactLink
            href={moderationHref(look.staff, target.id)}
            icon="moderator"
            title={t("staffPage")}
          />
        ) : null}
        {pastedHref ? (
          <FactLink href={pastedHref} icon="link" title={t("openPasted")} external />
        ) : null}
      </div>
      {pasted ? (
        <p className="m-0 mt-2 flex items-center gap-1 text-[11.5px] text-muted">
          <span className="shrink-0">{t("pasted")}</span>
          <Mono className="min-w-0 truncate" title={pasted}>
            {pasted}
          </Mono>
          <CopyButton value={pasted} label={t("copyPasted")} />
        </p>
      ) : null}
    </section>
  );
}

function ReportFacts({ ticket }: FactsProps) {
  const t = useTranslations("modTickets.facts.report");
  const tt = useTranslations("modTickets.targetTypes");
  const lookups = useLookupWords();
  const r = ticket.content_report;
  if (!r) return null;
  const look = targetLook(r.target_type);
  return (
    <section className={CARD} data-testid="facts-report">
      <p className={LABEL}>{t("k")}</p>
      <div className="mt-2">
        <Fact k={t("status")}>
          <span data-testid="facts-report-status">
            {wordOr(r.status, REPORT_STATUSES, (k) => t(`statuses.${k}`))}
          </span>
        </Fact>
        <Fact k={t("reason")}>
          <span data-testid="facts-report-reason">
            {(REPORT_REASONS as readonly string[]).includes(r.reason_code)
              ? wordOr(r.reason_code, REPORT_REASONS, (k) => t(`reasons.${k}`))
              : lookups.named("reportReasons", r.reason_code)}
          </span>
        </Fact>
        <Fact k={t("target")}>{look ? tt(look.type) : r.target_type}</Fact>
      </div>
      <div className="mt-2.5 grid gap-1.5">
        <FactLink
          href={moderationHref("community", r.id)}
          icon="bubbles"
          title={t("open")}
          testId="facts-report-link"
        />
      </div>
    </section>
  );
}
