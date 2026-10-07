"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, Kbd, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";

import { saveOutcome, type Outcome } from "../../api";
import { changedFields, LIMITS, OUTCOME_FACTS } from "../../data";
import { ErrorLine, Switch } from "../common";
import { ActionBar, DetailHead, KBD_ON_RED } from "../layout";
import { ActiveChip, DescriptionField, Field, useAppLabel, useOutcomeFact } from "./parts";
import { NumberField } from "../settings/fields";

interface OutcomeDraft {
  description: string;
  score_weight: number;
  claimant_credibility_penalty: number;
  claimant_strike: boolean;
  active: boolean;
}

function toDraft(o: Outcome): OutcomeDraft {
  return {
    description: o.description,
    score_weight: o.score_weight,
    claimant_credibility_penalty: o.claimant_credibility_penalty,
    claimant_strike: o.claimant_strike,
    active: o.active,
  };
}

/**
 * A claim outcome (a fact, never "won / lost"): its words, its weight in the score, what the
 * claimant loses when a claim ends this way, active. Its category, who sets it and the claims it
 * fits come with the code (shown, not changed).
 */
export function OutcomeEditor({
  outcome,
  onSaved,
  onWeightChanged,
}: {
  outcome: Outcome;
  onSaved: (saved: Outcome) => void;
  onWeightChanged: () => void;
}) {
  const t = useTranslations("modSystem.lists");
  const label = useAppLabel("outcomes")(outcome.code);
  const factWords = useOutcomeFact();
  const before = toDraft(outcome);
  const [d, setD] = useState<OutcomeDraft>(() => before);
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const patch = changedFields(before, { ...d, description: d.description.trim() });
  const valid =
    d.description.trim() !== "" &&
    Number.isFinite(d.score_weight) &&
    Number.isFinite(d.claimant_credibility_penalty);
  const dirty = Object.keys(patch).length > 0;
  const set = <K extends keyof OutcomeDraft>(k: K, v: OutcomeDraft[K]) =>
    setD((x) => ({ ...x, [k]: v }));

  const save = async () => {
    if (!dirty || !valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveOutcome(outcome.code, patch);
      const weighs = "score_weight" in patch || "claimant_credibility_penalty" in patch;
      toast.success(t("savedOutcome", { code: saved.code }), {
        description: Object.keys(patch)
          .map((k) => t(`fields.${k}` as "fields.description"))
          .join(" · "),
        action: weighs ? { label: t("recompute"), onClick: onWeightChanged } : undefined,
      });
      refreshModCounts();
      onSaved(saved);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex min-h-full flex-1 flex-col"
      data-testid="outcome-editor"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void save();
        }
      }}
    >
      <DetailHead
        label={t("outcomes.one")}
        title={label ?? outcome.code}
        aside={<ActiveChip active={d.active} />}
      >
        <p className="m-0 mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
          <Mono className="text-[12px] text-text">{outcome.code}</Mono>
          {OUTCOME_FACTS.map((f) => (
            <Chip key={f} variant="neutral">
              {t(`facts.${f}`)} · {factWords(f, outcome[f])}
            </Chip>
          ))}
        </p>
      </DetailHead>

      <div className="flex flex-col gap-5 px-4 py-4">
        <Field
          label={t("fields.description")}
          htmlFor="outcome-description"
          hint={t("outcomeHint")}
        >
          <DescriptionField
            id="outcome-description"
            value={d.description}
            onChange={(v) => set("description", v)}
            max={LIMITS.outcomeDescription}
            label={t("fields.description")}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4 max-[640px]:grid-cols-1">
          <Field label={t("fields.score_weight")} hint={t("weightHint", LIMITS.outcomeWeight)}>
            <NumberField
              key={`w${round}`}
              value={d.score_weight}
              integer={false}
              min={LIMITS.outcomeWeight.min}
              max={LIMITS.outcomeWeight.max}
              step={LIMITS.outcomeWeight.step}
              onChange={(v) => set("score_weight", v ?? Number.NaN)}
              label={t("fields.score_weight")}
            />
          </Field>
          <Field
            label={t("fields.claimant_credibility_penalty")}
            hint={t("weightHint", LIMITS.penalty)}
          >
            <NumberField
              key={`p${round}`}
              value={d.claimant_credibility_penalty}
              integer={false}
              min={LIMITS.penalty.min}
              max={LIMITS.penalty.max}
              step={LIMITS.penalty.step}
              onChange={(v) => set("claimant_credibility_penalty", v ?? Number.NaN)}
              label={t("fields.claimant_credibility_penalty")}
            />
          </Field>
        </div>
        <div className="flex items-center gap-3">
          <Switch
            checked={d.claimant_strike}
            onChange={(v) => set("claimant_strike", v)}
            label={t("fields.claimant_strike")}
          />
          <span className="text-[13px]">
            <strong>{t("fields.claimant_strike")}</strong>{" "}
            <span className="text-muted">{d.claimant_strike ? t("strikeOn") : t("strikeOff")}</span>
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Switch
            checked={d.active}
            onChange={(v) => set("active", v)}
            label={t("fields.active")}
            testId="outcome-active"
          />
          <span className="text-[13px]">
            <strong>{d.active ? t("active") : t("inactive")}</strong>{" "}
            <span className="text-muted">{t("activeOutcomeHint")}</span>
          </span>
        </div>
        {error ? <ErrorLine error={error} /> : null}
      </div>

      <ActionBar>
        <Button
          size="sm"
          onClick={() => void save()}
          disabled={!dirty || !valid}
          loading={busy}
          data-testid="outcome-save"
        >
          {t("save")}
          <Kbd className={KBD_ON_RED}>Ctrl ↵</Kbd>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!dirty || busy}
          onClick={() => {
            setD(before);
            setRound((r) => r + 1);
            setError(null);
          }}
        >
          {t("undo")}
        </Button>
      </ActionBar>
    </div>
  );
}
