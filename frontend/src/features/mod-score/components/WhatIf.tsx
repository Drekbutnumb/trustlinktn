"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon, Input, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { isTier } from "@/lib/api";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import { type ScoreSide, whatIf, type WhatIfResult } from "../api";
import {
  type Explained,
  explainOf,
  invalidFields,
  settingsOf,
  WHAT_IF_FIELDS,
  type WhatIfKey,
} from "../data";
import { Head, shortClaim } from "./parts";
import { ScoreExplain } from "./ScoreExplain";

export function TierWord({ tier }: { tier: string | null | undefined }) {
  const tiers = useTranslations("tiers");
  if (!tier) return <span className="text-muted">—</span>;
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

export function WhatIf({
  clusterId,
  side,
  explained,
  tier,
}: {
  clusterId: string;
  side: ScoreSide;
  explained: Explained;
  tier: string;
}) {
  const t = useTranslations("modScore.whatIf");
  const format = useFormatter();
  const [without, setWithout] = useState<string[]>([]);
  const [values, setValues] = useState<Partial<Record<WhatIfKey, string>>>({});
  const [result, setResult] = useState<WhatIfResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const bad = invalidFields(values);
  const n = (v: number) => format.number(v, { maximumFractionDigits: 2 });

  const run = async () => {
    setBusy(true);
    setFailed(false);
    try {
      setResult(
        await whatIf(clusterId, side, { without_claim_ids: without, settings: settingsOf(values) }),
      );
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    setWithout([]);
    setValues({});
    setResult(null);
    setFailed(false);
  };
  const trial = result ? explainOf(result.breakdown, result.score) : null;

  return (
    <details className="rounded-lg border border-line bg-panel" data-testid="score-what-if">
      <summary className="flex cursor-pointer items-center gap-2 px-3.5 py-2.5 text-[13px] font-bold">
        <Icon name="sliders" size={14} className="text-muted" />
        {t("title")}
      </summary>
      <div className="flex flex-col gap-4 border-t border-line2 px-3.5 py-3">
        <p className="m-0 text-[12px] text-muted">{t("hint")}</p>
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend className="mb-1.5 p-0">
            <Head>{t("leaveOut")}</Head>
          </legend>
          {explained.claims.length === 0 ? (
            <p className="m-0 text-[12px] text-muted">{t("noClaims")}</p>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {explained.claims.map((c) => {
              const on = without.includes(c.claim_id);
              return (
                <label
                  key={c.claim_id}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-sm border px-2 py-1 text-[12px]",
                    on ? "border-line-hi bg-panel2 line-through" : "border-line",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setWithout((w) =>
                        on ? w.filter((x) => x !== c.claim_id) : [...w, c.claim_id],
                      )
                    }
                    data-testid="what-if-claim"
                  />
                  <Mono className="text-[11px]">{shortClaim(c.claim_id)}</Mono>
                  <span className="text-muted">{n(c.weight)}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1.5 p-0">
            <Head>{t("settings")}</Head>
          </legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 max-[640px]:grid-cols-1">
            {WHAT_IF_FIELDS.map((f) => {
              const saved = f.param ? explained.params[f.param] : null;
              const invalid = bad.includes(f.key);
              return (
                <label key={f.key} className="flex flex-col gap-1 text-[12px]">
                  <span className="font-semibold">{t(`fields.${f.key}`)}</span>
                  <Input
                    inputMode="decimal"
                    value={values[f.key] ?? ""}
                    placeholder={
                      saved != null ? t("savedValue", { value: n(saved) }) : t("savedSetting")
                    }
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                    aria-invalid={invalid || undefined}
                    className="h-9 text-[13px]"
                    data-testid={`what-if-${f.key}`}
                  />
                  {invalid ? (
                    <span className="text-[11.5px] text-red-text">
                      {t("invalid", { min: f.min, max: f.max })}
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={run}
            loading={busy}
            disabled={bad.length > 0}
            data-testid="what-if-run"
          >
            {t("run")}
          </Button>
          <Button size="sm" variant="subtle" onClick={reset}>
            {t("reset")}
          </Button>
          {failed ? <span className="text-[12px] text-red-text">{t("error")}</span> : null}
        </div>
        {result && trial ? (
          <div className="flex flex-col gap-3" data-testid="what-if-result">
            <Head>{t("result")}</Head>
            <dl className="m-0 grid grid-cols-3 gap-2 max-[640px]:grid-cols-1">
              <div className="rounded-md border border-line2 bg-input px-3 py-2">
                <dt className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                  {t("score")}
                </dt>
                <dd className="m-0 mt-1 font-mono text-[13px]">
                  {n(explained.score)} →{" "}
                  <strong data-testid="what-if-score">{n(result.score)}</strong>
                </dd>
              </div>
              <div className="rounded-md border border-line2 bg-input px-3 py-2">
                <dt className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                  {t("tier")}
                </dt>
                <dd className="m-0 mt-1 flex flex-wrap items-center gap-1.5">
                  <TierWord tier={tier} /> → <TierWord tier={result.tier} />
                  {result.proposed_tier ? (
                    <span className="text-[11.5px] text-muted">
                      {t("proposed")} <TierWord tier={result.proposed_tier} />
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="rounded-md border border-line2 bg-input px-3 py-2">
                <dt className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                  {t("groups")}
                </dt>
                <dd className="m-0 mt-1 font-mono text-[13px]">
                  {explained.independent_groups} →{" "}
                  <strong data-testid="what-if-groups">{trial.independent_groups}</strong>
                </dd>
              </div>
            </dl>
            <p className="m-0 flex items-center gap-1.5 text-[12px] text-muted">
              <Icon name="lock" size={12} />
              {t("notSaved")}
            </p>
            <details>
              <summary className="cursor-pointer text-[12px] font-bold text-muted">
                {t("details")}
              </summary>
              <div className="mt-3">
                <ScoreExplain explained={trial} testId="what-if-explain" />
              </div>
            </details>
          </div>
        ) : null}
      </div>
    </details>
  );
}
