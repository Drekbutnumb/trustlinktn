"use client";

import { useTranslations } from "next-intl";

import { Button, Chip, Icon, Kbd, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { AiCheck, ClaimCase } from "../api";
import {
  calcNotes,
  checkDetailCode,
  checkValues,
  evidenceOrder,
  isKnown,
  reasonValues,
  typeRouteKey,
  type CalcNote,
  type CheckWords,
} from "../data";
import { Cites, Code, DateText, Label, Panel, Section, StatusChip, useLabels } from "./bits";

/**
 * A note of the calculation in the page's words: a fast-track reason (`ai.reasons.<key>`) or the
 * router's reason (`ai.routeReasons.<code>`). Lines without a code are shown by the caller.
 */
function useNoteWords(): (note: Exclude<CalcNote, { kind: "text" }>) => string {
  const t = useTranslations("modClaims.ai");
  const codes = useTranslations("modClaims.codes");
  const format = useFormatter();
  const labels = useLabels();
  return (note) => {
    if (note.kind === "route")
      return t("routeNote", {
        reason: t(`routeReasons.${note.key}` as "routeReasons.high_risk"),
      });
    const values = reasonValues(note.params, {
      percent: (n) => format.number(n, { style: "percent" }),
      check: (code) =>
        isKnown("checks", code) ? codes(`checks.${code}` as "checks.target_in_evidence") : code,
      type: (code) => labels.type(code) ?? code,
    });
    return t(`reasons.${note.key}` as "reasons.fast_track_off", values);
  };
}

/**
 * A check's result in the page's words (its `detail_code` + values), and what the type model's
 * check adds about the external AI; null for a check stored before the codes (the API's text).
 */
function useCheckWords(): (check: AiCheck) => { text: string; route: string | null } | null {
  const t = useTranslations("modClaims.ai");
  const codes = useTranslations("modClaims.codes");
  const format = useFormatter();
  const labels = useLabels();
  const words: CheckWords = {
    date: (iso) => {
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? iso : format.dateTime(d, { dateStyle: "medium" });
    },
    list: (xs, type = "conjunction") => format.list(xs, { type }),
    money: (amount, currency) => {
      const n = Number(amount);
      if (!Number.isFinite(n)) return currency ? `${amount} ${currency}` : amount;
      return currency && /^[A-Z]{3}$/.test(currency)
        ? format.number(n, { style: "currency", currency })
        : format.number(n);
    },
    kind: (code) => labels.kind(code),
    type: (code) => labels.type(code) ?? code,
    sanction: (code) =>
      isKnown("sanctions", code)
        ? codes(`sanctions.${code}` as "sanctions.account_suspended")
        : code,
    problem: (code, values) => t(`problems.${code}` as "problems.strikes", values),
  };
  return (check) => {
    const known = checkDetailCode(check);
    if (!known) return null;
    const values = checkValues(check.detail_params, words);
    const text = t(
      `details.${known.check}.${known.detail}` as "details.type_confident.model_reads",
      values,
    );
    const route = typeRouteKey(check.detail_params);
    return {
      text,
      route: route
        ? t(`typeRoute.${route.key}` as "typeRoute.teacherReads", {
            type: route.type ? words.type(route.type) : "",
          })
        : null,
    };
  };
}

/** A check's state: passed, not passed, could not run (null); an outline, never a filled dot. */
function CheckMark({ passed }: { passed: boolean | null }) {
  const t = useTranslations("modClaims.ai");
  const look =
    passed === true
      ? { icon: "check" as const, cls: "border-line-hi text-green", label: t("passed") }
      : passed === false
        ? { icon: "alert" as const, cls: "border-line-hi text-warn-text", label: t("notPassed") }
        : { icon: "circleDash" as const, cls: "border-line2 text-faint", label: t("notRun") };
  return (
    <span
      role="img"
      aria-label={look.label}
      title={look.label}
      className={cn("grid size-6 shrink-0 place-items-center rounded-full border", look.cls)}
    >
      <Icon name={look.icon} size={12} />
    </span>
  );
}

/**
 * The claim's type (it decides which evidence the checks expect), then the AI evidence checks:
 * facts about the evidence, each citing the evidence ids it read (P1, P2...), never a verdict.
 * The moderator can run them again; the AI never decides.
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
  const wordOf = useCheckWords();
  const ai = c.ai_checks;
  const order = evidenceOrder(c);
  // Why the fast-track left the claim (fasttrack.py reasons) and why the router let its engine
  // answer, in words (the API's text for a reason stored before the codes), under the checks.
  const noteWords = useNoteWords();
  const notes = ai ? calcNotes(ai) : [];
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
        <p
          className="m-0 mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-line2 pb-3 text-[13px]"
          data-testid="mod-claim-type"
        >
          <Label className="inline">{t("case.facts.type")}</Label>
          <strong>{labels.type(c.claim.type) ?? t("list.unclassified")}</strong>
          {c.claim.classified_by ? (
            <span className="text-[12px] text-muted">
              {t("case.classifiedBy")} <Code list="classifiedBy" code={c.claim.classified_by} />
            </span>
          ) : null}
        </p>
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
                <CheckRow key={check.code} check={check} files={order} words={wordOf(check)} />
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
                    <StatusChip tone="done">{t("ai.sameType")}</StatusChip>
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
            {notes.length ? (
              <details className="mt-3 text-[12px]" data-testid="mod-claim-ai-notes">
                <summary className="cursor-pointer font-bold text-muted">{t("ai.notes")}</summary>
                <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0">
                  {notes.map((note, i) => (
                    <li key={i} className="text-muted" data-testid="mod-claim-ai-note">
                      {note.kind === "text" ? (
                        <>
                          <span className="me-1.5 font-mono text-[10px] tracking-[0.08em] uppercase">
                            {t("ai.apiText")}
                          </span>
                          <Mono className="text-[11px]" lang="en">
                            {note.text}
                          </Mono>
                        </>
                      ) : (
                        noteWords(note)
                      )}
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

/**
 * One check: its state, what it looks at, its weight, what it found (in the page's words, or the
 * API's text marked as such for a check stored before the codes), the evidence it cites (P1...).
 */
function CheckRow({
  check,
  files,
  words,
}: {
  check: AiCheck;
  files: string[];
  words: { text: string; route: string | null } | null;
}) {
  const t = useTranslations("modClaims.ai");
  return (
    <li
      className="flex gap-2.5 border-b border-line2 py-2 last:border-b-0"
      data-testid="mod-claim-ai-check"
      data-code={check.code}
      data-detail={check.detail_code ?? undefined}
    >
      <CheckMark passed={check.passed} />
      <div className="min-w-0 flex-1">
        <p className="m-0 flex flex-wrap items-center gap-x-2 text-[13px]">
          <strong>
            <Code list="checks" code={check.code} />
          </strong>
          <Mono className="text-[10.5px] text-faint">{t("weight", { n: check.weight })}</Mono>
        </p>
        {words ? (
          <p className="m-0 mt-0.5 text-[12.5px] text-muted" data-testid="mod-claim-ai-detail">
            {words.text}
            {words.route ? <span className="block">{words.route}</span> : null}
          </p>
        ) : check.detail ? (
          <p className="m-0 mt-0.5 text-[12px] text-muted" data-testid="mod-claim-ai-detail">
            <span className="me-1.5 font-mono text-[10px] tracking-[0.08em] uppercase">
              {t("apiText")}
            </span>
            <span lang="en">{check.detail}</span>
          </p>
        ) : null}
        {check.evidence_ids.length ? (
          <p className="m-0 mt-1">
            <Cites
              label={t("cites")}
              cites={check.evidence_ids.map((id) => ({ kind: "evidence" as const, id }))}
              files={files}
              entries={[]}
            />
          </p>
        ) : null}
      </div>
    </li>
  );
}
