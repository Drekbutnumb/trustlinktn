"use client";

import { useTranslations } from "next-intl";

import { Button, Chip, Icon, Kbd } from "@/components/ui";
import {
  ActionBar,
  AgeTag,
  CaseCard,
  CopyId,
  FullDate,
  SectionHead,
  ShortcutHints,
  StaffUserCard,
} from "@/features/mod-stores";

import type { Appeal } from "../api";
import {
  AGE,
  APPELLANT_ROLES,
  canOverturn,
  DECISIONS,
  known,
  readContext,
  SHORTCUTS,
  TARGET_LOOK,
  targetOf,
  type Decision,
} from "../data";
import { ClaimFiles } from "./ClaimFiles";
import { DecisionSide } from "./DecisionSide";
import { OUTLINE_CHIP } from "./parts";
import { useWords } from "./words";

/**
 * One appeal: the appealed decision and its reason on one side, the appeal's text and its author
 * on the other; for a claim, its case with every file; then Maintenir / Changer in the sticky bar.
 */
export function AppealCase({
  appeal,
  now,
  onDecide,
  onBack,
}: {
  appeal: Appeal;
  now: number;
  onDecide: (d: Decision) => void;
  onBack: () => void;
}) {
  const t = useTranslations("modAppeals");
  const type = targetOf(appeal);
  const context = readContext(appeal);
  const look = type ? TARGET_LOOK[type] : null;

  const head = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("case.label")}
        </span>
        <Chip variant="strong">
          {look ? <Icon name={look.icon} size={12} /> : null}
          {type ? t(`types.${type}`) : appeal.target_type}
        </Chip>
        {!appeal.decision_current ? (
          <Chip variant="neutral" dot dotClassName="bg-red" className={OUTLINE_CHIP}>
            {t("row.changed")}
          </Chip>
        ) : null}
        <AgeTag at={appeal.created_at} now={now} thresholds={AGE} />
        <span className="flex-1" />
        <CopyId id={appeal.id} copyLabel={t("copy")} copiedLabel={t("copied")} />
      </div>
      <h2
        className="m-0 font-display text-[24px] font-bold tracking-[-0.02em] [overflow-wrap:anywhere]"
        data-testid="appeal-title"
      >
        {context?.type === "claim_outcome"
          ? context.title
          : context?.type === "ownership_rejection"
            ? `@${context.handle ?? context.url ?? ""}`
            : type
              ? t(`types.${type}`)
              : appeal.target_type}
      </h2>
    </>
  );

  const footer = (
    <ActionBar
      hints={
        <ShortcutHints
          items={SHORTCUTS.map((s) => ({ keys: s.keys, label: t(`keys.${s.id}` as "keys.move") }))}
        />
      }
    >
      {DECISIONS.map((d) => (
        <Button
          key={d.id}
          size="sm"
          variant={d.tone === "primary" ? "primary" : "secondary"}
          disabled={d.id === "overturn" && !canOverturn(appeal)}
          onClick={() => onDecide(d.id)}
          data-testid={`appeal-${d.id}`}
        >
          <Icon name={d.icon} size={14} />
          {t(`decisions.${d.id}`)}
          <Kbd className="ms-1 border-line-hi text-current">{d.key}</Kbd>
        </Button>
      ))}
    </ActionBar>
  );

  return (
    <CaseCard
      head={head}
      footer={footer}
      onBack={onBack}
      backLabel={t("back")}
      testId="appeal-case"
    >
      <div className="grid grid-cols-2 gap-5 max-[1100px]:grid-cols-1">
        <DecisionSide appeal={appeal} context={context} />
        <AppealSide
          appeal={appeal}
          role={context?.type === "claim_outcome" ? context.appellantRole : null}
        />
      </div>
      {context?.type === "claim_outcome" && context.claimId ? (
        <ClaimFiles claimId={context.claimId} />
      ) : null}
    </CaseCard>
  );
}

/** The appeal itself: its text (it carries no file), when it was filed, who filed it. */
function AppealSide({ appeal, role }: { appeal: Appeal; role: string | null }) {
  const t = useTranslations("modAppeals");
  const words = useWords();
  const r = known(APPELLANT_ROLES, role);
  return (
    <section className="flex min-w-0 flex-col gap-3" data-testid="appeal-side">
      <SectionHead>{t("case.appeal")}</SectionHead>
      <blockquote
        className="m-0 rounded-tile border border-line-hi bg-input px-4 py-3 text-[14.5px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-line text-text"
        data-testid="appeal-text"
      >
        {appeal.text}
      </blockquote>
      <p className="m-0 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
        <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
          {t("case.filedAt")}
        </span>
        <FullDate at={appeal.created_at} />
      </p>
      <p className="m-0 flex items-center gap-1.5 text-[12.5px] text-faint">
        <Icon name="info" size={13} />
        {t("case.noFiles")}
      </p>
      <StaffUserCard
        userId={appeal.appellant_id}
        title={t("case.appellant")}
        role={r ? t(`roles.${r}`) : undefined}
        words={words.user}
        testId="appellant"
      />
    </section>
  );
}
