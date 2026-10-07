"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Button, Icon, Mono, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { isTier } from "@/lib/api";
import { moderationHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import { getScore, type TargetScore } from "../api";
import { shortId } from "../data";
import { useErrorText, useLoad } from "../hooks";
import { Code, CopyId, DateText, ErrorLine, Label, Panel, Section } from "./bits";

/** The numbers of the breakdown shown as tiles (keys of `ScoreOut.breakdown`). */
const BREAKDOWN_TILES = [
  "independent_groups",
  "reviewed",
  "under_review",
  "under_final_review",
] as const;
/** The parameters of the score version (keys of `breakdown.params`). */
const PARAMS = ["enter", "stay", "min_reporters", "saturation", "half_life_days"] as const;

function TierChip({ tier }: { tier: string }) {
  const tiers = useTranslations("tiers");
  if (!isTier(tier)) return <Mono className="text-[12px]">{tier}</Mono>;
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-xs px-2 text-[12px] font-bold",
        TIER_LOOK[tier].chipClassName,
      )}
    >
      {tiers(`${tier}.label` as "resolved.label")}
    </span>
  );
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** The weighted claims of the score (each opens its own case). */
function weightsOf(score: TargetScore): { claim_id: string; weight: number }[] {
  const list = (score.breakdown as { claims?: unknown }).claims;
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => x as { claim_id?: unknown; weight?: unknown })
    .filter((x) => typeof x.claim_id === "string" && num(x.weight) != null)
    .map((x) => ({ claim_id: x.claim_id as string, weight: x.weight as number }));
}

/**
 * The target's internal score (staff only: no public page ever shows the number), recomputed by
 * the API: the tier, a proposed top tier to confirm, the breakdown and its parameters, and the
 * claims that weigh in it (each opens its case).
 */
export function ScorePart({
  claimId,
  round,
  onConfirmTier,
}: {
  claimId: string;
  /** A new number = load again (after confirming a tier). */
  round: number;
  onConfirmTier: (score: TargetScore) => void;
}) {
  const t = useTranslations("modClaims.score");
  const parts = useTranslations("modClaims.parts");
  const format = useFormatter();
  const errorText = useErrorText();
  const score = useLoad(`score:${claimId}:${round}`, (signal) => getScore(claimId, signal));
  const s = score.data;
  const b = (s?.breakdown ?? {}) as Record<string, unknown>;
  const params = (b.params ?? {}) as Record<string, unknown>;
  const weights = s ? weightsOf(s) : [];
  return (
    <Section
      id="score"
      icon="sliders"
      title={parts("score")}
      aside={
        <Button size="sm" variant="subtle" onClick={score.reload} loading={score.loading && !!s}>
          {t("recompute")}
        </Button>
      }
    >
      <Panel className="p-4" data-testid="mod-claim-score">
        <p className="m-0 flex items-start gap-2 text-[12px] text-muted">
          <Icon name="lock" size={12} className="mt-0.5 shrink-0" />
          {t("staffOnly")}
        </p>
        {!s && score.loading ? <Skeleton className="mt-3 h-24" /> : null}
        {!s && !score.loading && score.error ? (
          <ErrorLine className="mt-3" text={errorText(score.error)} onRetry={score.reload} />
        ) : null}
        {s ? (
          <>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <Label>{t("score")}</Label>
                <span
                  className="font-display text-[30px] leading-none font-bold"
                  data-testid="mod-claim-score-value"
                >
                  {format.number(s.score, { maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <Label>{t("tier")}</Label>
                <TierChip tier={s.tier} />
              </div>
              {s.proposed_tier ? (
                <div className="flex flex-col gap-1">
                  <Label>{t("proposed")}</Label>
                  <span className="flex items-center gap-2">
                    <TierChip tier={s.proposed_tier} />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onConfirmTier(s)}
                      data-testid="mod-claim-confirm-tier"
                    >
                      {t("confirmTier")}
                    </Button>
                  </span>
                </div>
              ) : null}
            </div>
            <dl className="m-0 mt-3 grid grid-cols-4 gap-2 max-sm:grid-cols-2">
              {BREAKDOWN_TILES.map((k) => (
                <div key={k} className="rounded-lg border border-line2 bg-input px-2.5 py-2">
                  <dt>
                    <Label>{t(`breakdown.${k}`)}</Label>
                  </dt>
                  <dd className="m-0 mt-0.5 font-display text-[18px] font-bold">
                    {num(b[k]) ?? "—"}
                  </dd>
                </div>
              ))}
            </dl>
            {weights.length ? (
              <div className="mt-3">
                <Label>{t("weights")}</Label>
                <ul className="m-0 mt-1 flex list-none flex-col p-0">
                  {weights.map((w) => (
                    <li key={w.claim_id} className="border-b border-line2 last:border-b-0">
                      <Link
                        href={moderationHref("claims", w.claim_id)}
                        aria-current={w.claim_id === claimId ? "page" : undefined}
                        className="flex items-center gap-2 py-1.5 text-[12.5px] text-text no-underline hover:text-red-text aria-[current=page]:font-bold"
                      >
                        <Mono className="text-[11px]">{shortId(w.claim_id)}</Mono>
                        <span className="flex-1 text-muted">
                          {w.claim_id === claimId ? t("thisClaim") : t("otherClaim")}
                        </span>
                        <Mono className="text-[11.5px]">
                          {format.number(w.weight, { maximumFractionDigits: 3 })}
                        </Mono>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <details className="mt-3 text-[12px]">
              <summary className="cursor-pointer font-bold text-muted">{t("params")}</summary>
              <dl className="m-0 mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
                {PARAMS.map((p) => (
                  <div
                    key={p}
                    className="flex items-baseline justify-between gap-2 border-b border-line2 pb-1"
                  >
                    <dt className="text-muted">{t(`paramNames.${p}`)}</dt>
                    <dd className="m-0">
                      <Mono>{num(params[p]) ?? "—"}</Mono>
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line2 pt-2.5 text-[11.5px] text-muted">
              <span>
                {t("side")} <Code list="sides" code={s.side} />
              </span>
              <span>
                {t("version")} <Mono>{s.score_version}</Mono>
              </span>
              <span>
                {t("computed")} <DateText at={s.computed_at} />
              </span>
              <span className="inline-flex items-center gap-1">
                {t("cluster")} <CopyId id={s.cluster_id} />
              </span>
            </div>
          </>
        ) : null}
      </Panel>
    </Section>
  );
}
