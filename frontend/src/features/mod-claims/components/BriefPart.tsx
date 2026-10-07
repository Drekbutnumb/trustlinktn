"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Chip, Icon, type IconName } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { ClaimCase } from "../api";
import {
  BRIEF_FILE_STATUSES,
  BRIEF_LANGUAGES,
  briefKey,
  briefValues,
  CLAIM_FACT_PARTS,
  evidenceOrder,
  isKnown,
  parseCite,
  splitEntries,
  type BriefGroup,
  type BriefWords,
} from "../data";
import { Cites, Code, DateText, Label, Panel, Section, useLabels } from "./bits";

type Brief = NonNullable<ClaimCase["ai_brief"]>;
type BriefItem = Brief["differences"][number];
type BriefQuestion = Brief["questions"][number];
type BriefFile = Brief["evidence"][number];
type BriefSide = NonNullable<Brief["respondent"]>;

interface Ctx {
  /** The words of one item: the page's own for a known code, else the API's text. */
  word: (group: BriefGroup, item: BriefItem) => string;
  files: string[];
  entries: string[];
}

/**
 * The reasoning brief (`CaseOut.ai_brief`): what each side says, what each file shows and does
 * not show, the differences, what is missing and neutral questions, every fact with the files or
 * entries it cites. Information for the moderator, never a decision; the checks themselves are in
 * the "Vérifications automatiques" part. Shown only when the API gives a brief (AI module on).
 */
export function BriefPart({ c }: { c: ClaimCase }) {
  const t = useTranslations("modClaims.brief");
  const tc = useTranslations("modClaims");
  const codes = useTranslations("modClaims.codes");
  const format = useFormatter();
  const labels = useLabels();
  const b = c.ai_brief;
  if (!b) return null;

  const w: BriefWords = {
    date: (iso) => {
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? iso : format.dateTime(d, { dateStyle: "medium" });
    },
    list: (xs) => format.list(xs, { type: "conjunction" }),
    kind: (code) => labels.kind(code),
    entryType: (code) =>
      isKnown("entryTypes", code) ? codes(`entryTypes.${code}` as "entryTypes.opening") : code,
    by: (code) =>
      isKnown("classifiedBy", code) ? codes(`classifiedBy.${code}` as "classifiedBy.user") : code,
    type: (code) => labels.type(code) ?? code,
    platform: (code) => labels.platform(code) ?? code,
    language: (code) =>
      (BRIEF_LANGUAGES as readonly string[]).includes(code) ? t(`languages.${code as "fr"}`) : code,
  };

  const word = (group: BriefGroup, item: BriefItem): string => {
    const key = briefKey(group, item);
    if (!key) return item.text;
    const values = briefValues(item.params, w);
    if (group === "say") {
      if (key === "title") return t("say.title", { title: c.claim.title });
      if (key === "claim_facts") {
        const parts = CLAIM_FACT_PARTS.filter((p) =>
          p === "incident"
            ? "incident_date" in values
            : p === "order"
              ? !!item.params?.order
              : p in values,
        ).map((p) => t(`claimFacts.${p}`, values));
        return t("say.claim_facts", { parts: format.list(parts, { type: "unit" }) });
      }
      return t(`say.${key}` as "say.type", values);
    }
    if (group === "file") return t(`file.${key}` as "file.amounts", values);
    return t(`list.${key}` as "list.ask_kind", values);
  };

  const ctx: Ctx = {
    word,
    files: evidenceOrder(c),
    entries: splitEntries(c).thread.map((e) => e.id),
  };

  return (
    <Section
      id="brief"
      icon="eye"
      title={tc("parts.brief")}
      aside={
        <span className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
          <Chip variant="neutral">
            <Code list="engines" code={b.engine} />
          </Chip>
          <span className="inline-flex items-center gap-1">
            {t("generated")} <DateText at={b.generated_at} />
          </span>
        </span>
      }
    >
      <Panel className="flex flex-col gap-4 p-4" data-testid="mod-claim-brief">
        <p className="m-0 flex items-start gap-2 text-[12.5px] text-muted">
          <Icon name="info" size={13} className="mt-0.5 shrink-0" />
          {t("notice")}
        </p>
        {b.external_outdated ? (
          <p
            className="m-0 flex items-start gap-2 rounded-lg border border-line2 bg-warn-bg px-3 py-2 text-[12.5px] text-warn-text"
            data-testid="mod-claim-brief-outdated"
          >
            <Icon name="alert" size={13} className="mt-0.5 shrink-0" />
            {t("outdated")}
          </p>
        ) : null}
        {b.summary_by === "ai" ? (
          <div className="rounded-lg border border-line2 bg-panel2 px-3 py-2.5 text-[13px]">
            <Label>{t("aiSummary")}</Label>
            <p className="m-0 mt-1">
              {b.summary} <AiMark />
            </p>
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2">
          <SideBlock side={b.claimant} role="claimant" ctx={ctx} />
          {b.respondent ? (
            <SideBlock side={b.respondent} role="respondent" ctx={ctx} />
          ) : (
            <div className="rounded-lg border border-dashed border-line px-3 py-2.5">
              <Label>{t("sides.respondent")}</Label>
              <p
                className="m-0 mt-1.5 text-[13px] text-muted"
                data-testid="mod-claim-brief-no-answer"
              >
                {t("noAnswer")}
              </p>
            </div>
          )}
        </div>

        {b.evidence.length ? (
          <div>
            <Label>{t("head.files")}</Label>
            <ul
              className="m-0 mt-2 grid list-none gap-2 p-0 lg:grid-cols-2"
              data-testid="mod-claim-brief-files"
            >
              {b.evidence.map((f) => (
                <FileBlock key={f.evidence_id} f={f} ctx={ctx} />
              ))}
            </ul>
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2">
          <ListBlock
            title={t("head.differences")}
            empty={t("noDifferences")}
            items={b.differences}
            icon="alert"
            tone="text-warn-text"
            ctx={ctx}
            testId="mod-claim-brief-differences"
          />
          <ListBlock
            title={t("head.missing")}
            empty={t("noMissing")}
            items={b.missing}
            icon="circleDash"
            tone="text-muted"
            ctx={ctx}
            testId="mod-claim-brief-missing"
          />
        </div>

        {b.questions.length ? (
          <div data-testid="mod-claim-brief-questions">
            <p className="m-0 flex flex-wrap items-baseline gap-2">
              <Label>{t("head.questions")}</Label>
              <span className="text-[11.5px] text-muted">{t("questionsHint")}</span>
            </p>
            <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
              {b.questions.map((q, i) => (
                <QuestionRow key={i} q={q} ctx={ctx} />
              ))}
            </ul>
          </div>
        ) : null}

        {b.verification ? (
          <p className="m-0 border-t border-line2 pt-3 font-mono text-[11px] text-muted">
            {t("verification", { kept: b.verification.kept, dropped: b.verification.dropped })}
          </p>
        ) : null}
      </Panel>
    </Section>
  );
}

/** Written by the external AI (checked against the files it cites). */
function AiMark() {
  const t = useTranslations("modClaims.brief");
  return (
    <span
      title={t("byAiTitle")}
      className="ms-1 inline-flex h-[18px] items-center gap-0.5 rounded-full border border-line px-1.5 align-middle font-mono text-[10px] font-bold text-muted"
    >
      <Icon name="sparkles" size={10} />
      {t("byAi")}
    </span>
  );
}

/** One fact with its icon and what it cites. */
function ItemRow({
  text,
  item,
  icon,
  tone,
  ctx,
}: {
  text: string;
  item: Pick<BriefItem, "cites" | "by">;
  icon: IconName;
  tone: string;
  ctx: Ctx;
}) {
  const cites = item.cites.map(parseCite).filter((x) => x !== null);
  return (
    <li className="flex gap-2 text-[13px] leading-snug" data-testid="mod-claim-brief-item">
      <Icon name={icon} size={13} className={cn("mt-0.5 shrink-0", tone)} />
      <span className="min-w-0">
        {text}
        {item.by === "ai" ? <AiMark /> : null}{" "}
        <Cites cites={cites} files={ctx.files} entries={ctx.entries} />
      </span>
    </li>
  );
}

/** What one side says: its facts (title, type, the facts given, each entry...). */
function SideBlock({
  side,
  role,
  ctx,
}: {
  side: BriefSide;
  role: "claimant" | "respondent";
  ctx: Ctx;
}) {
  const t = useTranslations("modClaims.brief");
  return (
    <div
      className="rounded-lg border border-line2 bg-panel2 px-3 py-2.5"
      data-testid={`mod-claim-brief-${role}`}
    >
      <Label>{t(`sides.${role}`)}</Label>
      {side.summary_by === "ai" ? (
        <p className="m-0 mt-1.5 text-[13px]">
          {side.summary} <AiMark />
        </p>
      ) : null}
      <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
        {side.facts.map((f, i) => (
          <ItemRow
            key={i}
            text={ctx.word("say", f)}
            item={f}
            icon="chevronRight"
            tone="text-faint"
            ctx={ctx}
          />
        ))}
      </ul>
    </div>
  );
}

/** One file: P<n>, its kind and reading state, what it shows, does not show, and notes. */
function FileBlock({ f, ctx }: { f: BriefFile; ctx: Ctx }) {
  const t = useTranslations("modClaims.brief");
  const labels = useLabels();
  const n = ctx.files.indexOf(f.evidence_id) + 1 || f.number;
  const known = (BRIEF_FILE_STATUSES as readonly string[]).includes(f.status);
  const groups: { items: BriefItem[]; icon: IconName; tone: string; label: string }[] = [
    { items: f.shows, icon: "check", tone: "text-green", label: t("shows") },
    { items: f.does_not_show, icon: "minus", tone: "text-muted", label: t("doesNotShow") },
    { items: f.notes, icon: "alert", tone: "text-warn-text", label: t("notes") },
  ];
  return (
    <li
      className="rounded-lg border border-line2 px-3 py-2.5"
      data-testid="mod-claim-brief-file"
      data-evidence-id={f.evidence_id}
    >
      <p className="m-0 flex flex-wrap items-center gap-2 text-[13px]">
        <a
          href={`#ev-${f.evidence_id}`}
          title={t("fileCite", { n: `P${n}` })}
          className="rounded-xs border border-line px-1.5 py-px font-mono text-[11px] font-bold text-text no-underline hover:bg-panel2"
        >
          P{n}
        </a>
        <strong className="min-w-0">{labels.kind(f.kind)}</strong>
        <span className="flex-1" />
        <Chip variant={f.status === "read" ? "green" : f.status === "failed" ? "warn" : "neutral"}>
          {known ? t(`status.${f.status as "read"}`) : f.status}
        </Chip>
      </p>
      {groups.map((g) =>
        g.items.length ? (
          <div key={g.label} className="mt-2">
            <span className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
              {g.label}
            </span>
            <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
              {g.items.map((it, i) => (
                <ItemRow
                  key={i}
                  text={ctx.word("file", it)}
                  item={{ cites: [], by: it.by }}
                  icon={g.icon}
                  tone={g.tone}
                  ctx={ctx}
                />
              ))}
            </ul>
          </div>
        ) : null,
      )}
    </li>
  );
}

/** The differences, or what is missing (an empty list says so). */
function ListBlock({
  title,
  empty,
  items,
  icon,
  tone,
  ctx,
  testId,
}: {
  title: string;
  empty: string;
  items: BriefItem[];
  icon: IconName;
  tone: string;
  ctx: Ctx;
  testId: string;
}) {
  return (
    <div className="rounded-lg border border-line2 px-3 py-2.5" data-testid={testId}>
      <Label>{title}</Label>
      {items.length ? (
        <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
          {items.map((it, i) => (
            <ItemRow
              key={i}
              text={ctx.word("list", it)}
              item={it}
              icon={icon}
              tone={tone}
              ctx={ctx}
            />
          ))}
        </ul>
      ) : (
        <p className="m-0 mt-1.5 text-[13px] text-muted">{empty}</p>
      )}
    </div>
  );
}

/** A neutral question the moderator may ask, and to whom. */
function QuestionRow({ q, ctx }: { q: BriefQuestion; ctx: Ctx }) {
  const t = useTranslations("modClaims.brief");
  const cites = q.cites.map(parseCite).filter((x) => x !== null);
  return (
    <li className="flex flex-wrap items-start gap-2 rounded-lg border border-line2 bg-panel2 px-3 py-2 text-[13px]">
      <Chip variant="neutral">{t(`to.${q.to}`)}</Chip>
      <span className="min-w-0 flex-1">
        {ctx.word("list", q)}
        {q.by === "ai" ? <AiMark /> : null}{" "}
        <Cites cites={cites} files={ctx.files} entries={ctx.entries} />
      </span>
    </li>
  );
}
