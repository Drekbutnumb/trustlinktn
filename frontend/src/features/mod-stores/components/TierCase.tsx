"use client";

import { useTranslations } from "next-intl";

import { Led } from "@/components/brand";
import { Button, Chip, Icon, KeyValue, KeyValueList, Kbd, Mono, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { asTier, isTier } from "@/lib/api";
import { disputeHref, moderationHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import { staffCase, type Score } from "../api";
import {
  AGE,
  BREAKDOWN_COUNTS,
  breakdownOf,
  canConfirm,
  CONFIRM_KEY,
  isSide,
  known,
  PARAMS,
  SHORTCUTS,
  TARGET_TYPES,
  tierRules,
} from "../data";
import { useLoad } from "../kit/hooks";
import { ActionBar, CaseCard } from "../kit/layout";
import { shortId } from "../kit/logic";
import { AgeTag, CopyId, FullDate, SectionHead, ShortcutHints } from "../kit/parts";

/**
 * One target whose evidence reached the top tier: the internal score (staff only), the public tier
 * now and the one proposed, the two facts that put it there, the claims counted with their weight,
 * the settings used; then "Confirmer le niveau".
 */
export function TierCase({
  score,
  now,
  onConfirm,
  onBack,
}: {
  score: Score;
  now: number;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const t = useTranslations("modStores");
  const b = breakdownOf(score);
  const confirmable = canConfirm(score);
  const side = isSide(score.side) ? score.side : null;

  const head = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("tiers.case.title")}
        </span>
        {side ? <Chip variant="strong">{t(`sides.${side}`)}</Chip> : <Chip>{score.side}</Chip>}
        <AgeTag at={score.computed_at} now={now} thresholds={AGE.tiers} />
        <span className="flex-1" />
        <CopyId id={score.cluster_id} copyLabel={t("copy")} copiedLabel={t("copied")} />
      </div>
      <TargetName
        claimId={b.claims[0]?.claim_id ?? null}
        clusterId={score.cluster_id}
        sub={side ? t(`sidesSub.${side}`) : null}
      />
      <p className="m-0 inline-flex w-fit items-center gap-1.5 rounded-sm border border-line px-2 py-1 text-[11.5px] font-semibold text-muted">
        <Icon name="lock" size={12} />
        {t("tiers.internal")}
      </p>
    </>
  );

  const footer = (
    <ActionBar
      hints={
        <ShortcutHints
          items={SHORTCUTS.tiers.map((s) => ({
            keys: s.keys,
            label: t(`keys.${s.id}` as "keys.move"),
          }))}
        />
      }
    >
      <Button size="sm" disabled={!confirmable} onClick={onConfirm} data-testid="tier-confirm">
        <Icon name="check" size={14} />
        {t("tiers.confirm")}
        <Kbd className="ms-1 border-line-hi text-current">{CONFIRM_KEY}</Kbd>
      </Button>
      {!confirmable ? (
        <span className="text-[12.5px] text-muted">{t("tiers.case.nothing")}</span>
      ) : null}
    </ActionBar>
  );

  return (
    <CaseCard head={head} footer={footer} onBack={onBack} backLabel={t("back")} testId="tier-case">
      <Transition score={score} />
      <section className="flex flex-col gap-2">
        <SectionHead>{t("tiers.case.rules")}</SectionHead>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="tier-rules">
          {tierRules(score).map((r) => (
            <li
              key={r.id}
              className="flex items-center gap-3 rounded-md border border-line bg-input px-3.5 py-2.5"
            >
              <Led on={r.met} />
              <span className="flex-1 text-[13.5px] font-semibold">{t(`tiers.rule.${r.id}`)}</span>
              <Mono className="text-[12.5px] text-text-soft">
                {t("tiers.case.ruleNeed", { value: round(r.value), need: round(r.need) })}
              </Mono>
              <span
                className={cn("text-[11.5px] font-bold", r.met ? "text-green" : "text-warn-text")}
              >
                {r.met ? t("tiers.case.met") : t("tiers.case.notMet")}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <SectionHead>{t("tiers.case.counts")}</SectionHead>
        <dl className="m-0 grid grid-cols-4 overflow-clip rounded-xl border border-line2 bg-input max-[700px]:grid-cols-2">
          {BREAKDOWN_COUNTS.map((k) => (
            <div key={k} className="border-e border-line2 px-4 py-3 last:border-e-0">
              <dt className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                {t(`tiers.counts.${k}`)}
              </dt>
              <dd className="m-0 mt-1 font-display text-[24px] font-bold">{b[k]}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Claims score={score} />
      <section className="flex flex-col gap-2">
        <SectionHead>{t("tiers.case.params")}</SectionHead>
        <KeyValueList density="compact" layout="grid">
          {PARAMS.map((k) => (
            <KeyValue key={k} label={t(`tiers.params.${k}`)} value={String(b.params[k])} mono />
          ))}
          <KeyValue label={t("tiers.case.version")} value={score.score_version} mono />
          <KeyValue label={t("tiers.case.computed")} value={<FullDate at={score.computed_at} />} />
        </KeyValueList>
      </section>
    </CaseCard>
  );
}

const round = (n: number) => Math.round(n * 100) / 100;

/** The public tier now -> the tier proposed, and the internal score. */
function Transition({ score }: { score: Score }) {
  const t = useTranslations("modStores");
  const tiers = useTranslations("tiers");
  const chip = (code: string) => {
    const tier = asTier(code);
    return (
      <span
        className={cn(
          "inline-flex h-7 items-center rounded-sm px-2.5 text-[12.5px] font-bold",
          TIER_LOOK[tier].chipClassName,
        )}
      >
        {isTier(code) ? tiers(`${tier}.label`) : code}
      </span>
    );
  };
  return (
    <div className="flex flex-wrap items-end gap-x-8 gap-y-4" data-testid="tier-transition">
      <div className="flex flex-col gap-1.5">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("tiers.case.now")} → {t("tiers.case.proposed")}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {chip(score.tier)}
          <Icon name="arrowRight" size={16} className="text-muted rtl:-scale-x-100" />
          {score.proposed_tier ? chip(score.proposed_tier) : <span className="text-muted">—</span>}
        </span>
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("tiers.case.score")}
        </span>
        <span className="font-display text-[40px] leading-none font-bold" data-testid="tier-score">
          {round(score.score)}
          <span className="ms-1 text-[16px] text-muted">/ 100</span>
        </span>
      </div>
    </div>
  );
}

/** The claims the score counted, heaviest first, each a link to its case. */
function Claims({ score }: { score: Score }) {
  const t = useTranslations("modStores");
  const b = breakdownOf(score);
  const max = Math.max(...b.claims.map((c) => c.weight), 0.0001);
  return (
    <section className="flex flex-col gap-2">
      <SectionHead>{t("tiers.case.claims")}</SectionHead>
      {b.claims.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">{t("tiers.case.claimsNone")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="tier-claims">
          {b.claims.map((c) => (
            <li key={c.claim_id}>
              <Link
                href={moderationHref("claims", c.claim_id)}
                className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-line bg-panel px-3 py-2 text-text no-underline hover:border-line-hi hover:bg-panel2"
              >
                <Mono className="text-[12px] font-bold">{shortId(c.claim_id)}</Mono>
                <span className="relative h-1.5 overflow-clip rounded-full bg-line2" aria-hidden>
                  <span
                    className="absolute inset-y-0 start-0 rounded-full bg-(--tint)"
                    style={{ width: `${Math.max(4, (c.weight / max) * 100)}%` }}
                  />
                </span>
                <span className="flex items-center gap-2 text-[11.5px] text-muted">
                  <Mono>{t("tiers.case.weight", { w: round(c.weight) })}</Mono>
                  <span className="max-[640px]:hidden">
                    {t("tiers.case.group", { g: shortId(c.group, 6) })}
                  </span>
                  <Icon name="chevronRight" size={13} className="rtl:-scale-x-100" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Who the score is about, read from one of its claims (the staff case gives the target). */
function TargetName({
  claimId,
  clusterId,
  sub,
}: {
  claimId: string | null;
  clusterId: string;
  /** Which claims the score counts ("réclamations d'acheteurs"...). */
  sub: string | null;
}) {
  const t = useTranslations("modStores");
  const found = useLoad(claimId, (signal) => staffCase(claimId!, signal));
  const c = found.data;
  if (claimId && found.loading) return <Skeleton className="h-8 w-56" />;
  const type = c ? known(TARGET_TYPES, c.target.type) : null;
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("tiers.case.target")}
      </span>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2
          className="m-0 font-display text-[24px] font-bold tracking-[-0.02em] [overflow-wrap:anywhere]"
          data-testid="tier-target"
        >
          {c ? c.target.display : <Mono className="text-[20px]">{shortId(clusterId, 12)}</Mono>}
        </h2>
        {c ? (
          <span className="text-[12.5px] text-muted">
            {type ? t(`tiers.targetTypes.${type}`) : c.target.type}
            {sub ? ` · ${sub}` : null}
          </span>
        ) : (
          <span className="text-[12.5px] text-muted">
            {t("tiers.case.targetUnknown")}
            {sub ? ` · ${sub}` : null}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {claimId ? (
          <Link
            href={moderationHref("claims", claimId)}
            className="inline-flex items-center gap-1 text-[12.5px] font-bold text-text"
            data-testid="tier-open-claim"
          >
            {t("tiers.case.openClaim")}
            <Icon name="arrowRight" size={12} className="rtl:-scale-x-100" />
          </Link>
        ) : null}
        {c?.claim.case_number ? (
          <Link
            href={disputeHref(c.claim.case_number)}
            className="inline-flex items-center gap-1 text-[12.5px] font-bold text-text"
          >
            {t("tiers.case.publicDispute")} <Mono>{c.claim.case_number}</Mono>
            <Icon name="arrowRight" size={12} className="rtl:-scale-x-100" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
