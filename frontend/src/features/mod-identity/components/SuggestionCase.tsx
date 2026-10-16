"use client";

import { useTranslations } from "next-intl";

import { Button, Icon, Kbd } from "@/components/ui";
import {
  ActionBar,
  CaseCard,
  CopyId,
  FullDate,
  Notice,
  SectionHead,
  ShortcutHints,
} from "@/features/mod-stores";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import type { Suggestion } from "../api";
import {
  groupHref,
  memberTitle,
  SHORTCUTS,
  SUGGESTION_DECISIONS,
  type SuggestionDecision,
} from "../data";
import { EdgeStatusChip, MemberCard, ReasonChip } from "./parts";
import { useCodeWords } from "./words";

/**
 * One suggested link: both ends side by side (each with its group), why the system proposes it
 * (its reason in the database's words, where it was read: a claimant's file, a shared photo) and
 * the two decisions. A suggestion never merged anything: confirming it does, with a reason.
 */
export function SuggestionCase({
  s,
  onDecide,
  onBack,
}: {
  s: Suggestion;
  onDecide: (kind: SuggestionDecision) => void;
  onBack: () => void;
}) {
  const t = useTranslations("modIdentity");
  const words = useCodeWords();
  const about = words.reasonText(s.edge.reason);
  return (
    <CaseCard
      testId="suggestion-case"
      onBack={onBack}
      backLabel={t("back")}
      head={
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 font-display text-[19px] leading-tight font-bold">
              {t("case.title", { a: memberTitle(s.a), b: memberTitle(s.b) })}
            </h2>
            <span className="flex-1" />
            <CopyId id={s.edge.id} copyLabel={t("copyId")} copiedLabel={t("copied")} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <EdgeStatusChip status={s.edge.status} />
            <ReasonChip reason={s.edge.reason} />
            <span className="text-[12px] text-muted">
              {t("case.proposed")} <FullDate at={s.edge.created_at} />
            </span>
          </div>
        </>
      }
      footer={
        <ActionBar
          hints={
            <ShortcutHints
              items={SHORTCUTS.map((k) => ({ keys: k.keys, label: t(`keys.${k.id}`) }))}
            />
          }
        >
          {SUGGESTION_DECISIONS.map((d) => (
            <Button
              key={d.id}
              variant={d.tone === "primary" ? "primary" : "outline"}
              onClick={() => onDecide(d.id)}
              data-testid={`decide-${d.id}`}
            >
              <Icon name={d.icon} size={15} />
              {t(`decisions.${d.id}`)}
              <Kbd className="max-sm:hidden">{d.key}</Kbd>
            </Button>
          ))}
        </ActionBar>
      }
    >
      {s.same_group ? (
        <Notice tone="info" testId="same-group">
          {t("case.sameGroup")}
        </Notice>
      ) : null}
      <section className="flex flex-col gap-2.5" aria-labelledby="ends-head">
        <SectionHead id="ends-head">{t("case.ends")}</SectionHead>
        <div className="grid grid-cols-2 gap-3 max-[700px]:grid-cols-1">
          <MemberCard m={s.a} groupHref={groupHref(s.a.cluster_id)} />
          <MemberCard m={s.b} groupHref={groupHref(s.b.cluster_id)} />
        </div>
      </section>
      <section className="flex flex-col gap-2" aria-labelledby="why-head">
        <SectionHead id="why-head">{t("case.why")}</SectionHead>
        <p className="m-0 text-[13.5px] leading-snug text-text-soft">
          {about ?? words.reason(s.edge.reason)}
        </p>
        <p className="m-0 text-[13px] text-muted">
          {t("case.source", { source: words.source(s.edge.source_type) })}
        </p>
        {s.edge.claim_id ? (
          <div className="flex flex-wrap gap-2">
            <Link
              href={moderationHref("claims", s.edge.claim_id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-line-hi px-3 py-1.5 text-[12.5px] font-bold text-text no-underline hover:bg-panel2"
              data-testid="suggestion-claim"
            >
              <Icon name="claims" size={14} />
              {t("case.openClaim")}
            </Link>
            {s.edge.source_id ? (
              <Link
                href={moderationHref("evidence", s.edge.source_id)}
                className="inline-flex items-center gap-1.5 rounded-md border border-line-hi px-3 py-1.5 text-[12.5px] font-bold text-text no-underline hover:bg-panel2"
              >
                <Icon name="image" size={14} />
                {t("case.openFile")}
              </Link>
            ) : null}
          </div>
        ) : null}
        <p className="m-0 text-[12.5px] text-faint">{t("case.never")}</p>
      </section>
    </CaseCard>
  );
}
