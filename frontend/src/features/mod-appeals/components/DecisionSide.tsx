"use client";

import { useTranslations } from "next-intl";

import { Chip, Icon, KeyValue, KeyValueList, Mono } from "@/components/ui";
import { FullDate, Notice, OriginalImage, SectionHead } from "@/features/mod-stores";
import { Link } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { Appeal } from "../api";
import {
  CHALLENGE_METHODS,
  CLAIM_STATUSES,
  DIRECTIONS,
  known,
  SANCTION_KINDS,
  SANCTION_SOURCES,
  type ClaimContext,
  type Context,
  type OwnershipContext,
  type SanctionContext,
} from "../data";
import { OUTLINE_CHIP } from "./parts";
import { useErrorText, useWords } from "./words";

/**
 * The appealed decision, as the API keeps it (facts only): what was decided, when, its written
 * reason, and whether it still stands. One body per kind of appeal.
 */
export function DecisionSide({ appeal, context }: { appeal: Appeal; context: Context | null }) {
  const t = useTranslations("modAppeals");
  return (
    <section className="flex min-w-0 flex-col gap-3" data-testid="appeal-decision">
      <SectionHead>{t("case.decided")}</SectionHead>
      {appeal.decision_current ? (
        <p className="m-0 flex items-center gap-1.5 text-[12.5px] text-muted">
          <Icon name="check" size={13} />
          {t("case.current")}
        </p>
      ) : (
        <Notice tone="info" icon="alert" testId="appeal-changed">
          {t("case.changed")}
        </Notice>
      )}
      {context?.type === "claim_outcome" ? <ClaimBody c={context} /> : null}
      {context?.type === "ownership_rejection" ? <OwnershipBody c={context} /> : null}
      {context?.type === "sanction" ? <SanctionBody c={context} /> : null}
    </section>
  );
}

/** The written reason of the decision, in a quote block. */
function Reason({ text }: { text: string | null }) {
  const t = useTranslations("modAppeals");
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("case.reason")}
      </span>
      <blockquote
        className="m-0 rounded-md border-s-2 border-line-hi bg-panel2 px-3.5 py-2.5 text-[13.5px] leading-normal text-text"
        data-testid="decision-reason-text"
      >
        {text ?? <span className="text-muted">{t("case.noReason")}</span>}
      </blockquote>
    </div>
  );
}

function ClaimBody({ c }: { c: ClaimContext }) {
  const t = useTranslations("modAppeals");
  const lookups = useLookupWords();
  const status = known(CLAIM_STATUSES, c.status);
  const direction = known(DIRECTIONS, c.direction);
  return (
    <>
      {c.outcome ? (
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("case.claim.outcome")}
          </span>
          <Chip variant="strong" size="md" className="w-fit" data-testid="decision-outcome">
            {lookups.outcome(c.outcome) ?? c.outcome}
          </Chip>
        </div>
      ) : null}
      <Reason text={c.reason} />
      <KeyValueList density="compact">
        <KeyValue label={t("case.decidedAt")} value={<FullDate at={c.decidedAt} />} />
        <KeyValue
          label={t("case.claim.status")}
          value={status ? t(`statuses.${status}`) : c.status}
        />
        <KeyValue
          label={t("case.claim.direction")}
          value={direction ? t(`directions.${direction}`) : c.direction}
        />
      </KeyValueList>
      {c.claimId ? (
        <Link
          href={moderationHref("claims", c.claimId)}
          className="inline-flex w-fit items-center gap-1 text-[13px] font-bold text-text"
          data-testid="open-claim"
        >
          {t("case.claim.open")}
          <Icon name="arrowRight" size={13} className="rtl:-scale-x-100" />
        </Link>
      ) : null}
    </>
  );
}

function OwnershipBody({ c }: { c: OwnershipContext }) {
  const t = useTranslations("modAppeals");
  const words = useWords();
  const errorText = useErrorText();
  const method = known(CHALLENGE_METHODS, c.method);
  const status = known(["rejected", "verified", "pending_review"] as const, c.status);
  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("case.ownership.store")} · {words.platform(c.platform)}
        </span>
        <p className="m-0 text-[15px] font-bold">@{c.handle ?? c.url}</p>
        {c.url ? (
          <a
            href={c.url}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-muted no-underline hover:text-text"
            data-testid="appeal-open-store"
          >
            <span className="inline-flex items-center gap-1.5 font-bold text-text">
              <Icon name="link" size={12} />
              {t("case.ownership.open")}
            </span>
            <Mono className="[overflow-wrap:anywhere]">{c.url}</Mono>
          </a>
        ) : null}
      </div>
      <Reason text={c.reason} />
      <KeyValueList density="compact">
        <KeyValue label={t("case.decidedAt")} value={<FullDate at={c.decidedAt} />} />
        <KeyValue
          label={t("case.ownership.method")}
          value={method ? t(`methods.${method}`) : c.method}
        />
        <KeyValue
          label={t("case.ownership.status")}
          value={status ? t(`challengeStatuses.${status}`) : c.status}
        />
      </KeyValueList>
      <div className="flex flex-col gap-2">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("case.ownership.screenshot")}
        </span>
        {c.evidenceId ? (
          <OriginalImage
            evidenceId={c.evidenceId}
            words={words.original}
            errorText={errorText}
            testId="appeal-screenshot"
          />
        ) : (
          <p className="m-0 text-[13px] text-muted">{t("case.ownership.noScreenshot")}</p>
        )}
      </div>
    </>
  );
}

function SanctionBody({ c }: { c: SanctionContext }) {
  const t = useTranslations("modAppeals");
  const kind = known(SANCTION_KINDS, c.kind);
  const source = known(SANCTION_SOURCES, c.source);
  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("case.sanction.kind")}
        </span>
        <Chip
          variant="neutral"
          size="md"
          dot
          dotClassName="bg-red"
          className={cn(OUTLINE_CHIP, "w-fit")}
          data-testid="decision-sanction"
        >
          {kind ? t(`sanctions.${kind}`) : c.kind}
        </Chip>
      </div>
      <Reason text={c.reason} />
      <KeyValueList density="compact">
        <KeyValue
          label={t("case.sanction.source")}
          value={source ? t(`sources.${source}`) : c.source}
        />
        <KeyValue label={t("case.sanction.starts")} value={<FullDate at={c.startsAt} />} />
        <KeyValue
          label={t("case.sanction.ends")}
          value={c.endsAt ? <FullDate at={c.endsAt} /> : t("case.sanction.noEnd")}
        />
        {c.liftedAt ? (
          <KeyValue label={t("case.sanction.lifted")} value={<FullDate at={c.liftedAt} />} />
        ) : null}
      </KeyValueList>
    </>
  );
}
