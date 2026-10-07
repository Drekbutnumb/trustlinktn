"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Button, Chip, Icon, Kbd, Mono, Tooltip } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { AiCheck, ClaimCase } from "../api";
import { evidenceOrder } from "../data";
import { Code, DateText, Label, Panel, Section, useLabels } from "./bits";

/** A check's state: passed, not passed, could not run (null). */
function CheckMark({ passed }: { passed: boolean | null }) {
  const t = useTranslations("modClaims.ai");
  const look =
    passed === true
      ? { icon: "check" as const, cls: "bg-green-bg text-green", label: t("passed") }
      : passed === false
        ? { icon: "alert" as const, cls: "bg-warn-bg text-warn-text", label: t("notPassed") }
        : { icon: "circleDash" as const, cls: "bg-panel2 text-faint", label: t("notRun") };
  return (
    <span
      role="img"
      aria-label={look.label}
      title={look.label}
      className={cn("grid size-6 shrink-0 place-items-center rounded-full", look.cls)}
    >
      <Icon name={look.icon} size={12} />
    </span>
  );
}

/**
 * The AI evidence checks: facts about the evidence, each citing the evidence ids it read (P1,
 * P2...), never a verdict. The moderator can run them again; the AI never decides.
 */
export function AiPart({
  c,
  busy,
  onRun,
  onUseType,
}: {
  c: ClaimCase;
  busy: boolean;
  onRun: () => void;
  onUseType: (code: string) => void;
}) {
  const t = useTranslations("modClaims");
  const format = useFormatter();
  const labels = useLabels();
  const ai = c.ai_checks;
  const order = evidenceOrder(c);
  const counts = ai
    ? {
        passed: ai.checks.filter((x) => x.passed === true).length,
        failed: ai.checks.filter((x) => x.passed === false).length,
        open: ai.checks.filter((x) => x.passed === null).length,
      }
    : null;
  return (
    <Section
      id="ai"
      icon="sparkles"
      title={t("parts.ai")}
      aside={
        <Button
          size="sm"
          variant="subtle"
          onClick={onRun}
          loading={busy}
          data-testid="mod-claim-ai-run"
        >
          {busy ? null : <Icon name="refresh" size={13} />}
          {t("ai.run")}
          <Kbd className="max-md:hidden">I</Kbd>
        </Button>
      }
    >
      <Panel className="p-4" data-testid="mod-claim-ai">
        <p className="m-0 flex items-start gap-2 text-[12.5px] text-muted">
          <Icon name="info" size={13} className="mt-0.5 shrink-0" />
          {t("ai.rule")}
        </p>
        {!ai ? (
          <p className="m-0 mt-3 text-[13px] text-muted" data-testid="mod-claim-ai-none">
            {t("ai.none")}
          </p>
        ) : (
          <>
            <dl className="m-0 mt-3 grid grid-cols-3 gap-2 text-[12.5px]">
              {(["passed", "failed", "open"] as const).map((k) => (
                <div key={k} className="rounded-lg border border-line2 bg-input px-2.5 py-2">
                  <dt>
                    <Label>{t(`ai.counts.${k}`)}</Label>
                  </dt>
                  <dd className="m-0 mt-0.5 font-display text-[20px] font-bold">{counts![k]}</dd>
                </div>
              ))}
            </dl>
            <ul className="m-0 mt-3 flex list-none flex-col p-0" data-testid="mod-claim-ai-checks">
              {ai.checks.map((check) => (
                <CheckRow key={check.code} check={check} order={order} />
              ))}
            </ul>
            {ai.type_suggestion ? (
              <div className="mt-3 rounded-lg border border-line2 bg-panel2 px-3 py-2.5 text-[12.5px]">
                <Label>{t("ai.typeSuggestion")}</Label>
                <p className="m-0 mt-1 flex flex-wrap items-center gap-2">
                  <strong>{labels.type(ai.type_suggestion.code)}</strong>
                  <Mono className="text-muted">
                    {format.number(ai.type_suggestion.confidence, { style: "percent" })}
                  </Mono>
                  <Mono className="text-[10.5px] text-faint">{ai.type_suggestion.model}</Mono>
                  <span className="flex-1" />
                  {ai.type_suggestion.code !== c.claim.type ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onUseType(ai.type_suggestion!.code)}
                    >
                      {t("ai.useType")}
                    </Button>
                  ) : (
                    <Chip variant="green">{t("ai.sameType")}</Chip>
                  )}
                </p>
                {ai.type_suggestion.explanation.length ? (
                  <p className="m-0 mt-1.5 flex flex-wrap gap-1">
                    <span className="text-muted">{t("ai.words")}</span>
                    {ai.type_suggestion.explanation.map((w) => (
                      <Chip key={w} variant="neutral">
                        {w}
                      </Chip>
                    ))}
                  </p>
                ) : null}
              </div>
            ) : null}
            <dl className="m-0 mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line2 pt-3 text-[12px]">
              <div>
                <dt>
                  <Label>{t("ai.route")}</Label>
                </dt>
                <dd className="m-0 mt-0.5">
                  <Code list="ftDecisions" code={ai.decision} />
                </dd>
              </div>
              <div>
                <dt>
                  <Label>{t("ai.confidence")}</Label>
                </dt>
                <dd className="m-0 mt-0.5">
                  <Mono>
                    {ai.confidence != null
                      ? format.number(ai.confidence, { style: "percent" })
                      : "—"}
                  </Mono>
                </dd>
              </div>
              <div>
                <dt>
                  <Label>{t("ai.engine")}</Label>
                </dt>
                <dd className="m-0 mt-0.5">
                  {ai.route ? <Code list="engines" code={ai.route.engine} /> : "—"}
                </dd>
              </div>
              <div>
                <dt>
                  <Label>{t("ai.evaluated")}</Label>
                </dt>
                <dd className="m-0 mt-0.5">
                  <DateText at={ai.evaluated_at} />
                </dd>
              </div>
              <div>
                <dt>
                  <Label>{t("ai.pending")}</Label>
                </dt>
                <dd className="m-0 mt-0.5">
                  <Mono>{ai.evidence_pending}</Mono>
                </dd>
              </div>
              <div>
                <dt>
                  <Label>{t("ai.version")}</Label>
                </dt>
                <dd className="m-0 mt-0.5">
                  <Mono>{ai.version}</Mono>
                </dd>
              </div>
            </dl>
            {ai.reasons.length || ai.route?.reason ? (
              <details className="mt-3 text-[12px]">
                <summary className="cursor-pointer font-bold text-muted">{t("ai.notes")}</summary>
                <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0">
                  {[...ai.reasons, ...(ai.route?.reason ? [ai.route.reason] : [])].map((r, i) => (
                    <li key={i}>
                      <Mono className="text-[11px] text-muted">{r}</Mono>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </>
        )}
      </Panel>
    </Section>
  );
}

/** One check: its state, what it looks at, its weight, the detail the API wrote, the evidence it cites. */
function CheckRow({ check, order }: { check: AiCheck; order: string[] }) {
  const t = useTranslations("modClaims.ai");
  return (
    <li
      className="flex gap-2.5 border-b border-line2 py-2 last:border-b-0"
      data-testid="mod-claim-ai-check"
    >
      <CheckMark passed={check.passed} />
      <div className="min-w-0 flex-1">
        <p className="m-0 flex flex-wrap items-center gap-x-2 text-[13px]">
          <strong>
            <Code list="checks" code={check.code} />
          </strong>
          <Mono className="text-[10.5px] text-faint">{t("weight", { n: check.weight })}</Mono>
        </p>
        <Tooltip content={t("detailTitle")}>
          <Mono className="mt-0.5 block text-[11px] leading-snug text-muted">{check.detail}</Mono>
        </Tooltip>
        {check.evidence_ids.length ? (
          <p className="m-0 mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted">
            {t("cites")}
            {check.evidence_ids.map((id) => {
              const n = order.indexOf(id) + 1;
              return (
                <a
                  key={id}
                  href={`#ev-${id}`}
                  title={id}
                  className="rounded-xs border border-line px-1.5 py-px font-mono text-[10.5px] font-bold text-text no-underline hover:bg-panel2"
                >
                  {n > 0 ? `P${n}` : id.slice(0, 8)}
                </a>
              );
            })}
          </p>
        ) : null}
      </div>
    </li>
  );
}
