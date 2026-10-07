"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

import { Chip, Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { isTier, type Reference } from "@/lib/api";
import { moderationHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import type { CaseEntry, ClaimCase, ClaimSummary, PublishResult, TargetScore } from "../api";
import { outcomeAllowed, shortId } from "../data";
import { Code, Label, useLabels } from "./bits";

type ClaimTypeRef = Reference["claim_types"][number];
type OutcomeRef = Reference["claim_outcomes"][number];

const selectClass =
  "h-10 w-full rounded-md border border-line bg-input px-2.5 text-[13.5px] text-text";

/** Approve: the moderator confirms the reported number / store appears in the evidence (required). */
export function ApproveFields({
  c,
  targetOk,
  onTargetOk,
  types,
  type,
  onType,
}: {
  c: ClaimCase;
  targetOk: boolean;
  onTargetOk: (v: boolean) => void;
  types: ClaimTypeRef[];
  type: string;
  onType: (v: string) => void;
}) {
  const t = useTranslations("modClaims.dialogs.approve");
  const labels = useLabels();
  const id = useId();
  return (
    <>
      <label
        className={cn(
          "flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3",
          targetOk ? "border-green bg-green-bg/40" : "border-warn-text bg-warn-bg/30",
        )}
        data-testid="mod-claim-target-confirm"
      >
        <input
          type="checkbox"
          checked={targetOk}
          onChange={(e) => onTargetOk(e.target.checked)}
          className="mt-1 size-4 shrink-0 accent-(--red)"
        />
        <span className="text-[13px]">
          <strong className="block">{t("target")}</strong>
          <Mono className="mt-0.5 block text-[12px] text-muted">{c.target.display}</Mono>
          <span className="mt-1 block text-[12px] text-muted">
            {c.suggested_target_confirmed ? t("suggested") : t("notSuggested")}
          </span>
        </span>
      </label>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-[13px] font-bold">
          {t("type")}
        </label>
        <select
          id={id}
          value={type}
          onChange={(e) => onType(e.target.value)}
          className={selectClass}
        >
          <option value="">{t("typeKeep")}</option>
          {types.map((x) => (
            <option key={x.code} value={x.code}>
              {labels.type(x.code)}
              {x.code === c.claim.type ? ` (${t("current")})` : ""}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/** Classify: the types that fit who reported whom (GET /reference). */
export function ClassifyFields({
  types,
  current,
  type,
  onType,
}: {
  types: ClaimTypeRef[];
  current: string | null;
  type: string;
  onType: (v: string) => void;
}) {
  const t = useTranslations("modClaims.dialogs.classify");
  const labels = useLabels();
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 text-[13px] font-bold">{t("pick")}</legend>
      <div className="grid max-h-[300px] gap-1.5 overflow-y-auto pe-1" role="radiogroup">
        {types.map((x) => (
          <label
            key={x.code}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 text-[13px]",
              type === x.code ? "border-text bg-panel2" : "border-line hover:bg-panel2",
            )}
          >
            <input
              type="radio"
              name="claim-type"
              value={x.code}
              checked={type === x.code}
              onChange={() => onType(x.code)}
              className="mt-0.5 accent-(--red)"
            />
            <span className="min-w-0 flex-1">
              <strong className="block">{labels.type(x.code)}</strong>
              {labels.typeDescription(x.code) ? (
                <span className="block text-[12px] leading-snug text-muted">
                  {labels.typeDescription(x.code)}
                </span>
              ) : null}
              <Mono className="text-[11px] text-faint">{x.code}</Mono>
            </span>
            {x.code === current ? <Chip variant="neutral">{t("current")}</Chip> : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Outcome: contested (needs both answers) or dismissed; the written reason follows. */
export function OutcomeFields({
  claim,
  outcomes,
  value,
  onChange,
}: {
  claim: ClaimSummary;
  outcomes: OutcomeRef[];
  value: string;
  onChange: (v: string) => void;
}) {
  const t = useTranslations("modClaims.dialogs.outcome");
  const labels = useLabels();
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 text-[13px] font-bold">{t("pick")}</legend>
      <div className="grid gap-1.5" role="radiogroup">
        {outcomes.map((o) => {
          const allowed = outcomeAllowed(o, claim);
          return (
            <label
              key={o.code}
              className={cn(
                "flex items-start gap-2.5 rounded-md border px-3 py-2 text-[13px]",
                allowed ? "cursor-pointer" : "cursor-not-allowed opacity-55",
                value === o.code ? "border-text bg-panel2" : "border-line hover:bg-panel2",
              )}
              data-testid={`outcome-${o.code}`}
            >
              <input
                type="radio"
                name="outcome"
                value={o.code}
                disabled={!allowed}
                checked={value === o.code}
                onChange={() => onChange(o.code)}
                className="mt-0.5 accent-(--red)"
              />
              <span className="min-w-0 flex-1">
                <strong className="block">{labels.outcome(o.code)}</strong>
                <span className="text-[11.5px] text-muted">
                  {t(`category.${o.category}` as "category.contested")}
                  {!allowed ? ` · ${t("needsAnswers")}` : ""}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Hide: the entry as it is (it stays stored, staff still see it). */
export function HideFields({ entry }: { entry: CaseEntry }) {
  const t = useTranslations("modClaims.dialogs.hide");
  return (
    <div className="rounded-lg border border-line2 bg-panel2 px-3.5 py-2.5 text-[13px]">
      <Label className="mb-1">
        <Code list="roles" code={entry.role} /> · <Code list="entryTypes" code={entry.entry_type} />
      </Label>
      <p className="m-0 line-clamp-4 whitespace-pre-wrap">{entry.text}</p>
      <p className="m-0 mt-1.5 text-[11.5px] text-muted">
        {t("files", { n: entry.evidence.length })} · <Mono>{shortId(entry.id)}</Mono>
      </p>
    </div>
  );
}

/** Confirm a top tier: from the current tier to the proposed one. */
export function ConfirmTierFields({ score }: { score: TargetScore }) {
  const tiers = useTranslations("tiers");
  const t = useTranslations("modClaims.dialogs.confirm_tier");
  const chip = (tier: string) =>
    isTier(tier) ? (
      <span
        className={cn(
          "inline-flex h-6 items-center rounded-xs px-2 text-[12px] font-bold",
          TIER_LOOK[tier].chipClassName,
        )}
      >
        {tiers(`${tier}.label` as "resolved.label")}
      </span>
    ) : (
      <Mono>{tier}</Mono>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line2 bg-panel2 px-3.5 py-3 text-[13px]">
      <span className="text-muted">{t("from")}</span>
      {chip(score.tier)}
      <Icon name="arrowRight" size={14} className="text-muted rtl:-scale-x-100" />
      {score.proposed_tier ? chip(score.proposed_tier) : null}
      <span className="basis-full text-[12px] text-muted">
        <Code list="sides" code={score.side} /> · <Mono>{score.score}</Mono>
      </span>
    </div>
  );
}

/** What the publication did: the files now public, the ones still to review (each opens its page). */
export function PublishResultView({ result }: { result: PublishResult }) {
  const t = useTranslations("modClaims.dialogs.publish");
  return (
    <div className="flex flex-col gap-3 text-[13px]" data-testid="mod-claim-publish-result">
      <p className="m-0 flex items-center gap-2">
        <Icon name="check" size={14} className="text-green" />
        <strong>{t("published", { n: result.published.length })}</strong>
      </p>
      {result.needs_review.length ? (
        <div>
          <p className="m-0 font-bold text-warn-text">
            {t("needsReview", { n: result.needs_review.length })}
          </p>
          <ul className="m-0 mt-1.5 flex list-none flex-wrap gap-1.5 p-0">
            {result.needs_review.map((id) => (
              <li key={id}>
                <Link
                  href={moderationHref("evidence", id)}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-line px-2 font-mono text-[11.5px] font-bold text-text no-underline hover:bg-panel2"
                >
                  <Icon name="eyeOff" size={11} />
                  {shortId(id)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="m-0 text-muted">{t("allDone")}</p>
      )}
    </div>
  );
}
