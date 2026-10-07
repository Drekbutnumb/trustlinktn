"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Button, Icon, LoadMore, Skeleton, toast, useCursorPagination } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";

import { listTerms, upsertTerm, type AiOverview, type AiTerm } from "../../api";
import {
  activeParam,
  categoryChips,
  neighbour,
  nextAfter,
  TERM_STATES,
  termStateOf,
} from "../../data";
import { ErrorLine, FilterChip, KeysLegend, useErrorText } from "../bits";
import { useCategoryName } from "../names";
import { PickHint, SplitView } from "../SplitView";
import { useAiQuery } from "../useAiQuery";
import { useListKeys } from "../useListKeys";
import { TermForm } from "./TermForm";
import { TermRow } from "./TermRow";

const NEW = "new";

/**
 * "IA › Glossaire": the Derja / Arabizi words the AI reads ("3arboun" → avance), alphabetical,
 * searchable, by category; suggestions found by the external AI wait for a confirmation. Adding,
 * correcting, confirming or deactivating a word is one form (models use it from their next
 * training).
 */
export function GlossaryPart({
  overview,
  round,
  onChanged,
}: {
  overview: AiOverview | null;
  round: number;
  onChanged: () => void;
}) {
  const t = useTranslations("modAi.glossary");
  const common = useTranslations("modAi.common");
  const categoryName = useCategoryName();
  const errorText = useErrorText();
  const q = useAiQuery();
  const state = termStateOf(q.get("state"));
  const category = q.get("category");
  const search = q.get("q") ?? "";
  const id = q.get("id");
  const [typed, setTyped] = useState(search);
  const [version, setVersion] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const list = useCursorPagination(
    (cursor, signal) =>
      listTerms({ q: search, category, active: activeParam(state) }, cursor, signal),
    { key: `${state}|${category ?? ""}|${search}|${round}|${version}`, getKey: (x) => x.term },
  );
  const items = list.items;
  const terms = items.map((x) => x.term);
  const current = id && id !== NEW ? (items.find((x) => x.term === id) ?? null) : null;
  const [focus, setFocus] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const g = overview?.glossary;
  const stateCount = { all: g?.terms, active: g?.active, suggested: g?.suggested } as const;

  // the search follows what is typed, after a short pause (the address keeps it)
  useEffect(() => {
    if (typed === search) return;
    const timer = window.setTimeout(() => q.set({ q: typed.trim() || null, id: null }), 300);
    return () => window.clearTimeout(timer);
  }, [typed, search, q]);

  const open = (term: string | null) => {
    setFocus(term);
    q.set({ id: term });
  };
  const saved = (x: AiTerm, next?: string | null) => {
    setVersion((n) => n + 1);
    refreshModCounts();
    onChanged();
    q.set({ id: next === undefined ? x.term : next });
  };
  /** A suggestion confirmed in one click: applied as proposed; the next suggestion opens. */
  const confirm = async (x: AiTerm) => {
    setConfirming(x.term);
    try {
      const r = await upsertTerm({
        term: x.term,
        normalized: x.normalized,
        meaning: x.meaning,
        category: x.category,
        active: true,
      });
      toast.success(t("confirmed", { term: r.term, normalized: r.normalized }));
      saved(r, state === "suggested" ? nextAfter(terms, x.term) : x.term);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setConfirming(null);
    }
  };
  const move = (step: number) => {
    const next = neighbour(terms, focus ?? id, step);
    setFocus(next);
    if (next) document.getElementById(`ai-term-${next}`)?.scrollIntoView({ block: "nearest" });
  };
  useListKeys("glossary", {
    next: () => move(1),
    prev: () => move(-1),
    open: () => open(focus ?? terms[0] ?? null),
    close: () => open(null),
    search: () => searchRef.current?.focus(),
    new: () => open(NEW),
    confirm: () => {
      const x = items.find((i) => i.term === (focus ?? id));
      if (x && !x.active) void confirm(x);
    },
  });
  const setFilter = (patch: Record<string, string | null>) => q.set({ ...patch, id: null });

  const listSide = (
    <>
      <div className="flex flex-col gap-2 border-b border-line2 p-3">
        <label className="flex h-9 items-center gap-2 rounded-md border border-line bg-input px-2.5 focus-within:border-line-hi">
          <Icon name="search" size={14} className="shrink-0 text-muted" />
          <input
            ref={searchRef}
            type="search"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={t("searchPh")}
            aria-label={t("searchAria")}
            maxLength={64}
            className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-text outline-none placeholder:text-muted"
            data-testid="ai-glossary-search"
          />
        </label>
        <p className="m-0 text-[11.5px] text-faint">{t("searchNote")}</p>
      </div>
      {list.status === "error" ? (
        <div className="p-3">
          <ErrorLine error={list.error} onRetry={() => void list.reload()} />
        </div>
      ) : null}
      <ul className="m-0 list-none p-0" data-testid="ai-glossary-list" aria-label={t("listAria")}>
        {list.loading && !items.length
          ? [0, 1, 2, 3, 4].map((i) => (
              <li key={i} className="border-b border-line2 px-3.5 py-3">
                <Skeleton className="h-9 w-full" />
              </li>
            ))
          : null}
        {list.status === "ready" && !items.length ? (
          <li
            className="px-4 py-10 text-center text-[13px] text-muted"
            data-testid="ai-glossary-empty"
          >
            {t("empty")}
          </li>
        ) : null}
        {items.map((x) => (
          <TermRow
            key={x.term}
            x={x}
            open={x.term === id}
            focused={x.term === focus}
            onOpen={() => open(x.term)}
            onConfirm={() => void confirm(x)}
            confirming={confirming === x.term}
          />
        ))}
      </ul>
      <div className="p-3">
        <LoadMore
          pagination={list}
          label={common("more")}
          loadingLabel={common("loading")}
          errorLabel={common("failed")}
          retryLabel={common("retry")}
        />
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-3" data-testid="ai-glossary">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label={t("statesAria")}
        >
          {TERM_STATES.map((s) => (
            <FilterChip
              key={s}
              active={state === s}
              onClick={() => setFilter({ state: s === "all" ? null : s })}
              count={stateCount[s] ?? null}
              testId={`ai-term-state-${s}`}
            >
              {t(`states.${s}`)}
            </FilterChip>
          ))}
        </div>
        <span className="flex-1" />
        <Button size="sm" onClick={() => open(NEW)} className="gap-1.5" data-testid="ai-term-new">
          <Icon name="plus" size={14} />
          {t("new")}
        </Button>
      </div>
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label={t("categoriesAria")}
      >
        <FilterChip active={!category} onClick={() => setFilter({ category: null })}>
          {t("allCategories")}
        </FilterChip>
        {categoryChips(g?.by_category ?? {}).map((c) => (
          <FilterChip
            key={c}
            active={category === c}
            onClick={() => setFilter({ category: category === c ? null : c })}
            count={g?.by_category[c] ?? 0}
            testId={`ai-term-cat-${c}`}
          >
            {categoryName(c)}
          </FilterChip>
        ))}
      </div>
      <KeysLegend part="glossary" />
      <SplitView
        testId="ai-glossary-split"
        listWidth="400px"
        open={!!id}
        onBack={() => open(null)}
        backLabel={t("back")}
        list={listSide}
        detail={
          id && id !== NEW && !current && list.status === "ready" ? (
            <PickHint>
              <span className="flex flex-col items-center gap-2">
                {t("notInList", { term: id })}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setTyped(id);
                    q.set({ q: id, state: null, category: null });
                  }}
                >
                  {t("findIt")}
                </Button>
              </span>
            </PickHint>
          ) : (
            <TermForm
              // a word opened by its link loads after the form: a new key when it arrives, so the form
              // starts from the word (not from the empty new-word state); a new word keeps one key
              key={current ? `term:${current.term}` : id && id !== NEW ? `id:${id}` : NEW}
              term={current}
              categories={categoryChips(g?.by_category ?? {})}
              presetCategory={category}
              onSaved={(x) => saved(x)}
            />
          )
        }
      />
    </div>
  );
}
