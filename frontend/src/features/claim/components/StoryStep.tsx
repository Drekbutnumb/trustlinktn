"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon } from "@/components/ui";
import type { components } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";

import { ASK_FIELDS, TIMELINE_MAX, isAskCode, type AskField } from "../data";
import type { StoryLine } from "../rules";
import { Pill, Rule, Step } from "./parts";

type ClaimType = components["schemas"]["ClaimTypeRef"];
type Missing = { field: string; code: string };

export const TEXT_MAX = 2000;

export interface StoryProps {
  done: boolean;
  text: string;
  onText: (text: string) => void;
  /** The person's own words, kept when the helper rewrote them. */
  original: string | null;
  onRestore: () => void;
  title: string;
  onTitle: (title: string) => void;
  incidentDate: string;
  onDate: (day: string) => void;
  amount: string;
  onAmount: (amount: string) => void;
  today: string;
  types: ClaimType[];
  type: string | null;
  onType: (code: string | null) => void;
  labels: string[];
  /** What the helper could not find (`missing` codes), each focusing its field. */
  missing: Missing[];
  helperRan: boolean;
  helperBusy: boolean;
  onHelper: () => void;
  onAsk: (field: AskField) => void;
  numbers: string[];
  isPrivate: boolean;
  /** A delivery report: "Les faits, jour par jour". */
  storyline: boolean;
  timeline: StoryLine[];
  onTimeline: (lines: StoryLine[]) => void;
}

/** Part 2 · "Ce qui s'est passé": the story (with the helper), the title, the day, the amount, the type. */
export function StoryStep(p: StoryProps) {
  const t = useTranslations("claim");
  const [showOriginal, setShowOriginal] = useState(false);
  const asks = p.missing.filter((m, i, all) => all.findIndex((x) => x.code === m.code) === i);

  return (
    <Step n={2} title={t("story.title")} done={p.done}>
      <label htmlFor="cl-story" className="block text-[13.5px]">
        <strong>{t("story.label")}</strong> <span className="text-muted">· {t("story.langs")}</span>
      </label>
      <textarea
        id="cl-story"
        value={p.text}
        onChange={(e) => p.onText(e.target.value.slice(0, TEXT_MAX))}
        rows={5}
        placeholder={t("story.placeholder")}
        className="mt-1.5 w-full resize-y rounded-md border border-line bg-input p-3 text-[15px] leading-[1.6] text-text"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3 text-[12.5px] text-muted">
        <Button
          variant="secondary"
          size="sm"
          disabled={p.text.trim().length < 10}
          loading={p.helperBusy}
          onClick={p.onHelper}
        >
          <Icon name="sparkles" size={14} strokeWidth={2.2} />
          {t("story.helper")}
        </Button>
        {p.original !== null ? (
          <button
            type="button"
            aria-expanded={showOriginal}
            onClick={() => setShowOriginal((v) => !v)}
            className="h-8 rounded-md px-2 text-[13px] font-semibold text-muted hover:bg-panel2 hover:text-text"
            data-testid="original-toggle"
          >
            {showOriginal ? t("story.hideOriginal") : t("story.showOriginal")}
          </button>
        ) : null}
        <span className="min-w-0 flex-1">
          {p.helperRan ? t("story.helperDone") : t("story.helperNote")}
        </span>
        <span className="font-mono">
          {p.text.length} / {TEXT_MAX}
        </span>
      </div>

      {p.original !== null && showOriginal ? (
        <div className="mt-2 tl-up rounded-lg border border-line2 bg-input px-3 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex-1">
              <Rule>{t("story.originalK")}</Rule>
            </span>
            <button
              type="button"
              onClick={() => {
                p.onRestore();
                setShowOriginal(false);
              }}
              className="h-7 rounded-md px-2 text-[13px] font-bold text-text hover:bg-panel2"
              data-testid="original-restore"
            >
              {t("story.restore")}
            </button>
          </div>
          <p className="mt-1.5 mb-0 text-[13.5px] leading-[1.55] whitespace-pre-wrap text-text-soft">
            {p.original}
          </p>
        </div>
      ) : null}

      {asks.length > 0 ? (
        <div
          className="mt-2 flex tl-up flex-wrap items-center gap-2 text-[12.5px] text-muted"
          data-testid="helper-asks"
        >
          <span>{t("story.asksK")}</span>
          {asks.map((m) => (
            <button
              key={m.code}
              type="button"
              onClick={() => p.onAsk(ASK_FIELDS.get(m.code) ?? "story")}
              className="h-7 rounded-pill border border-dashed border-line-hi px-2.5 text-[12.5px] font-bold text-text hover:bg-panel2"
            >
              {isAskCode(m.code) ? t(`story.ask.${m.code}`) : t("story.ask.other")}
            </button>
          ))}
        </div>
      ) : null}

      {p.numbers.length > 0 ? (
        <p className="mt-2 mb-0 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
          {p.isPrivate ? t("story.staysPrivate") : t("story.willMask")}
          {p.numbers.map((n) => (
            <span
              key={n}
              className="rounded-xs border border-dashed border-warn-text px-1.5 font-mono text-warn-text"
            >
              {n}
            </span>
          ))}
        </p>
      ) : null}
      {p.labels.length > 0 ? (
        <p role="alert" className="mt-2 mb-0 text-[12.5px] text-red-text">
          {t("story.labels", { words: p.labels.join(", ") })}
        </p>
      ) : null}

      <label className="mt-3 block text-[13.5px]">
        <strong>{t("story.titleLabel")}</strong>{" "}
        <span className="text-muted">· {t("story.titleHint")}</span>
        <input
          id="cl-title"
          value={p.title}
          onChange={(e) => p.onTitle(e.target.value.slice(0, 120))}
          placeholder={t("story.titlePh")}
          className="mt-1.5 h-11 w-full rounded-md border border-line bg-input px-3 text-[15px] text-text"
        />
      </label>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block text-[13.5px]">
          <strong>{t("story.date")}</strong>
          <input
            id="cl-date"
            type="date"
            value={p.incidentDate}
            max={p.today}
            onChange={(e) => p.onDate(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-md border border-line bg-input px-3 font-mono text-[14px] text-text"
          />
        </label>
        <label className="block text-[13.5px]">
          <strong>{t("story.amount")}</strong>{" "}
          <span className="text-muted">· {t("story.optional")}</span>
          <input
            id="cl-amount"
            inputMode="decimal"
            value={p.amount}
            onChange={(e) => p.onAmount(e.target.value.replace(/[^\d.,]/g, "").replace(",", "."))}
            placeholder="0"
            className="mt-1.5 h-11 w-full rounded-md border border-line bg-input px-3 font-mono text-[14px] text-text"
          />
        </label>
      </div>
      {p.types.length > 0 ? (
        <div className="mt-3 text-[13.5px]">
          <strong>{t("story.type")}</strong>{" "}
          <span className="text-muted">· {t("story.typeHint")}</span>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {p.types.map((ty) => (
              <Pill
                key={ty.code}
                small
                on={p.type === ty.code}
                onClick={() => p.onType(p.type === ty.code ? null : ty.code)}
              >
                <TypeLabel code={ty.code} />
              </Pill>
            ))}
          </div>
        </div>
      ) : null}

      {p.storyline ? <Storyline lines={p.timeline} onLines={p.onTimeline} today={p.today} /> : null}
    </Step>
  );
}

/** "Les faits, jour par jour" (a delivery report): dated lines, sent as the storyline. */
function Storyline({
  lines,
  onLines,
  today,
}: {
  lines: StoryLine[];
  onLines: (lines: StoryLine[]) => void;
  today: string;
}) {
  const t = useTranslations("claim.storyline");
  const set = (i: number, change: Partial<StoryLine>) =>
    onLines(lines.map((l, j) => (j === i ? { ...l, ...change } : l)));
  return (
    <div className="mt-4 flex flex-col gap-2" data-testid="claim-storyline">
      <Rule>{t("k")}</Rule>
      <p className="m-0 text-[12.5px] text-muted">{t("note")}</p>
      {lines.length > 0 ? (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {lines.map((l, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={l.date}
                max={today}
                onChange={(e) => set(i, { date: e.target.value })}
                aria-label={t("dayAria", { n: i + 1 })}
                className="h-10 rounded-md border border-line bg-input px-2.5 font-mono text-[13px] text-text"
              />
              <input
                type="time"
                value={l.time}
                onChange={(e) => set(i, { time: e.target.value })}
                aria-label={t("timeAria", { n: i + 1 })}
                className="h-10 w-[104px] rounded-md border border-line bg-input px-2.5 font-mono text-[13px] text-text"
              />
              <input
                value={l.text}
                onChange={(e) => set(i, { text: e.target.value.slice(0, 300) })}
                placeholder={t("linePh")}
                aria-label={t("lineAria", { n: i + 1 })}
                className="h-10 min-w-[180px] flex-1 rounded-md border border-line bg-input px-2.5 text-[14px] text-text"
              />
              <button
                type="button"
                onClick={() => onLines(lines.filter((_, j) => j !== i))}
                aria-label={t("removeAria", { n: i + 1 })}
                className="grid size-9 place-items-center rounded-md text-muted hover:bg-panel2 hover:text-text"
              >
                <Icon name="close" size={13} strokeWidth={2.6} />
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {lines.length < TIMELINE_MAX ? (
        <Button
          size="sm"
          variant="subtle"
          className="self-start"
          onClick={() => onLines([...lines, { date: "", time: "", text: "" }])}
        >
          <Icon name="plus" size={13} strokeWidth={2.4} />
          {t("add")}
        </Button>
      ) : null}
    </div>
  );
}

/** A claim type's name in the page's locale (the database's words, src/lib/lookups). */
function TypeLabel({ code }: { code: string }) {
  const t = useTranslations("claimTypes");
  const lookups = useLookupWords();
  return <>{lookups.type(code) ?? t("other")}</>;
}
