"use client";

import { useTranslations } from "next-intl";

import { Chip, Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { disputeHref, moderationHref } from "@/lib/routes";

import type { ClaimCase, QueueItem } from "../api";
import { casePartsOf, CASE_PART_ICON, isKnown } from "../data";
import { Code, CopyId, DateText, Highlight, Label, Panel, useLabels, When } from "./bits";

/** The public state's chip (it describes the evidence: Non vérifié, Revue finale, Vérifié). */
const PUBLIC_STATE_CHIP = {
  unverified: "neutral",
  final_review: "warn",
  verified: "green",
} as const;

/**
 * The top of a case: number and ids, the states, the title, the facts of the filing as tiles,
 * the links to the public page and to the reporter's account, and the jump links to each part.
 */
export function CaseHeader({
  c,
  item,
  onBack,
}: {
  c: ClaimCase;
  item: QueueItem | null;
  onBack: () => void;
}) {
  const t = useTranslations("modClaims");
  const labels = useLabels();
  const k = c.claim;
  const type = labels.type(k.type);
  const facts: { id: string; value: React.ReactNode }[] = [
    {
      id: "amount",
      value: k.amount ? (
        <Mono className="text-[15px] font-bold">
          {k.amount} {k.currency}
        </Mono>
      ) : (
        "—"
      ),
    },
    { id: "incident", value: <DateText at={k.incident_date} withTime={false} /> },
    { id: "filed", value: <When at={k.created_at} className="text-[12.5px] text-text" /> },
    {
      id: "deadline",
      value: c.response_deadline ? (
        <When at={c.response_deadline} className="text-[12.5px] text-text" />
      ) : (
        "—"
      ),
    },
    { id: "platform", value: labels.platform(k.platform) ?? labels.carrier(k.carrier_code) ?? "—" },
    { id: "direction", value: <Code list="directions" code={k.direction} /> },
    {
      id: "type",
      value: (
        <span>
          {type ?? t("list.unclassified")}
          {k.classified_by ? (
            <span className="block text-[11px] text-muted">
              {t("case.classifiedBy")} <Code list="classifiedBy" code={k.classified_by} />
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: "outcome",
      value: k.outcome ? labels.outcome(k.outcome) : t("case.noOutcome"),
    },
  ];
  return (
    <Panel
      className="@container relative overflow-hidden p-5 max-sm:p-4"
      data-testid="mod-claim-header"
    >
      <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-(--tint)" />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-transparent px-2 text-[12px] font-bold text-text lg:hidden rtl:[&_svg]:-scale-x-100"
          data-testid="mod-claim-back"
        >
          <Icon name="arrowLeft" size={13} />
          {t("case.backToList")}
        </button>
        {k.case_number ? (
          <Mono className="text-[12px] font-bold text-text">{k.case_number}</Mono>
        ) : (
          <span className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
            {t("case.noCaseNumber")}
          </span>
        )}
        <CopyId id={k.id} />
        <span className="flex-1" />
        <Chip variant="strong" data-testid="mod-claim-status">
          <Code list="statuses" code={k.status} />
        </Chip>
        {k.public_state && isKnown("publicStates", k.public_state) ? (
          <Chip variant={PUBLIC_STATE_CHIP[k.public_state]}>
            <Code list="publicStates" code={k.public_state} />
          </Chip>
        ) : null}
        <Chip variant="neutral">
          <Icon name={k.visibility === "private" ? "lock" : "eye"} size={11} />
          <Code list="visibility" code={k.visibility} />
        </Chip>
        {k.final_review_pending || k.fast_tracked ? (
          <Chip variant="accent">
            <Icon name="sparkles" size={11} />
            {k.final_review_pending ? t("case.finalReviewPending") : t("case.fastTracked")}
          </Chip>
        ) : null}
        {k.content_hidden ? <Chip variant="warn">{t("case.contentHidden")}</Chip> : null}
        {item?.assigned_to_me ? (
          <Chip variant="green">
            <Icon name="userCheck" size={11} />
            {t("badges.assigned_me")}
          </Chip>
        ) : null}
      </div>

      <h2
        id="case-title"
        className="m-0 mt-3 font-display text-[24px] leading-tight font-bold max-sm:text-[20px]"
      >
        <Highlight text={k.title} words={c.label_words_found} />
      </h2>

      <dl className="m-0 mt-4 grid grid-cols-4 overflow-hidden rounded-lg border border-line2 bg-input @max-2xl:grid-cols-2">
        {facts.map((f) => (
          <div
            key={f.id}
            className="border-e border-b border-line2 px-3.5 py-2.5 @max-2xl:[&:nth-child(2n)]:border-e-0 [&:nth-child(4n)]:border-e-0"
          >
            <dt>
              <Label>{t(`case.facts.${f.id}` as "case.facts.amount")}</Label>
            </dt>
            <dd className="m-0 mt-1 text-[13px] leading-snug">{f.value}</dd>
          </div>
        ))}
      </dl>

      {k.outcome && c.outcome_reason ? (
        <p className="m-0 mt-3 rounded-lg border border-line2 bg-panel2 px-3.5 py-2.5 text-[13px]">
          <Label className="mb-1">{t("case.outcomeReason")}</Label>
          {c.outcome_reason}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
        {k.case_number && k.visibility === "public" ? (
          <Link
            href={disputeHref(k.case_number)}
            className="inline-flex items-center gap-1.5 font-bold text-text"
            data-testid="mod-claim-public-link"
          >
            <Icon name="eye" size={14} />
            {t("case.publicPage")}
          </Link>
        ) : null}
        <Link
          href={moderationHref("users", c.reporter.user_id)}
          className="inline-flex items-center gap-1.5 font-bold text-text"
          data-testid="mod-claim-reporter-link"
        >
          <Icon name="user" size={14} />
          {t("case.reporterAccount")}
        </Link>
        <span className="flex-1" />
        <nav aria-label={t("case.partsAria")} className="flex flex-wrap gap-1">
          {casePartsOf(c).map((p) => (
            <a
              key={p}
              href={`#case-${p}`}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-line px-2 text-[11.5px] font-semibold text-muted no-underline hover:bg-panel2 hover:text-text"
            >
              <Icon name={CASE_PART_ICON[p]} size={12} />
              {t(`parts.${p}` as "parts.story")}
            </a>
          ))}
        </nav>
      </div>
    </Panel>
  );
}
