"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import { Button, EmptyState, Icon, Kbd, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { useReference } from "@/lib/api";
import { wordIn, type Words } from "@/lib/lookups";

import {
  listClaimTypes,
  listEvidenceKinds,
  listOutcomes,
  listWordList,
  saveClaimType,
  saveEvidenceKind,
  saveOutcome,
  saveWordRow,
  type ClaimType,
  type EvidenceKind,
  type Outcome,
  type WordList,
  type WordRow,
} from "../../api";
import {
  ADDABLE_LISTS,
  canSwitch,
  isWordList,
  kindsUsage,
  listOf,
  matchesQuery,
  rowMatches,
  stepId,
  type ListId,
  type WordListId,
} from "../../data";
import { ErrorLine, FilterChip, ListSkeleton, useErrorText } from "../common";
import { useKeys, useLoad, useOnRefresh, useQueryState } from "../hooks";
import { KBD_ON_RED, ListRow, PickHint, SearchField, ShortcutBar, SplitView } from "../layout";
import { ClaimTypeEditor } from "./ClaimTypeEditor";
import { EvidenceKindEditor } from "./EvidenceKindEditor";
import { ListChips } from "./ListChips";
import { OutcomeEditor } from "./OutcomeEditor";
import { ActiveChip, useAppLabel, useOutcomeFact, useRowDescription } from "./parts";
import { WordRowEditor } from "./WordRowEditor";

type Row = {
  code: string;
  description: string;
  /** null: the list has no on / off flag. */
  active: boolean | null;
  name?: Words | null;
  descriptions?: Words | null;
};
const STATUS = ["all", "active", "inactive"] as const;
type Status = (typeof STATUS)[number];
const NEW = "new";

/** A row of the other lists in the shape of the claim lists' rows (its English description). */
function asRow(r: WordRow): Row {
  return { ...r, description: r.descriptions?.en ?? "" };
}

/**
 * Listes: the lookup lists the platform reads instead of hard-coded words, in groups — the claim
 * lists (claim types, claim outcomes, evidence kinds: their own editors) and the other lists
 * (report reasons, post and reaction kinds, payment methods, platforms, store states, verification
 * kinds, roles, identifier types, edge reasons: their words and, where the API allows, "active").
 * Each row has its name (and description where the list has one) in fr / ar / en (the pages show
 * their locale's). "Active" on or off with A, a new row with N where the API allows it; the opened
 * row is `?list=&id=`. A save refreshes the reference, so every page reads the new words.
 */
export function ListsPart() {
  const t = useTranslations("modSystem.lists");
  const locale = useLocale();
  const errorText = useErrorText();
  const q = useQueryState();
  const list = listOf(q.get("list"));
  const wordList: WordListId | null = isWordList(list) ? list : null;
  const openId = q.get("id");
  const types = useLoad(listClaimTypes, "types");
  const outcomes = useLoad(listOutcomes, "outcomes");
  const kinds = useLoad(listEvidenceKinds, "kinds");
  // the opened one of the other lists (nothing asked while a claim list is open)
  const words = useLoad(
    (signal) => listWordList(wordList as WordListId, signal),
    `words:${wordList}`,
    wordList !== null,
  );
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [cursor, setCursor] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const typeLabel = useAppLabel("claimTypes");
  const kindLabel = useAppLabel("evidenceKinds");
  const outcomeLabel = useAppLabel("outcomes");
  const describe = useRowDescription();
  const reference = useReference();
  useOnRefresh(() => void reference.reload().catch(() => undefined));

  const claimLoads = { claim_types: types, outcomes, evidence_kinds: kinds } as const;
  const current = wordList ? words : claimLoads[list as keyof typeof claimLoads];
  const rules: WordList | null = wordList ? words.data : null;
  const rows: readonly Row[] = wordList
    ? (words.data?.rows ?? []).map(asRow)
    : ((claimLoads[list as keyof typeof claimLoads].data ?? []) as readonly Row[]);
  const hasFlag = rows.some((r) => r.active !== null);
  const labelOf = (row: Row) =>
    wordList
      ? wordIn(row.name, locale)
      : list === "claim_types"
        ? typeLabel(row.code, row.name)
        : list === "outcomes"
          ? outcomeLabel(row.code, row.name)
          : kindLabel(row.code, row.name);
  const usage = useMemo(() => kindsUsage(types.data ?? []), [types.data]);
  const shown = rows
    .filter((r) => !hasFlag || status === "all" || (status === "active") === r.active)
    .filter(
      (r) =>
        !search ||
        matchesQuery(r.code, search) ||
        rowMatches(r, search) ||
        (labelOf(r) ?? "").toLowerCase().includes(search.toLowerCase()),
    );
  const ids = shown.map((r) => r.code);
  const addable = ADDABLE_LISTS.includes(list);
  const open = (id: string | null) => {
    setCursor(id);
    q.set({ id });
  };
  const toTools = () => q.set({ part: "tools", id: null, list: null });

  const replace = <T extends { code: string }>(
    load: { setData: (u: (p: T[] | null) => T[]) => void },
    saved: T,
  ) => {
    load.setData((prev) => {
      const all = prev ?? [];
      return all.some((r) => r.code === saved.code)
        ? all.map((r) => (r.code === saved.code ? saved : r))
        : [...all, saved].sort((a, b) => a.code.localeCompare(b.code));
    });
    // the other pages read the words from the cached reference: fetch it again
    reference.reload().catch(() => undefined);
  };
  const replaceWord = (saved: WordRow) => {
    const data = words.data;
    if (data)
      words.setData({ ...data, rows: data.rows.map((r) => (r.code === saved.code ? saved : r)) });
    reference.reload().catch(() => undefined);
  };

  const toggleActive = async () => {
    const row = rows.find((r) => r.code === openId);
    if (!row || row.active === null) return;
    if (wordList && (!rules || !canSwitch(rules, row.code))) return;
    const active = !row.active;
    try {
      if (wordList) replaceWord(await saveWordRow(wordList, row.code, { active }));
      else if (list === "claim_types") replace(types, await saveClaimType(row.code, { active }));
      else if (list === "outcomes") replace(outcomes, await saveOutcome(row.code, { active }));
      else replace(kinds, await saveEvidenceKind(row.code, { active }));
      toast.success(
        active ? t("nowActive", { code: row.code }) : t("nowInactive", { code: row.code }),
      );
      refreshModCounts();
    } catch (e) {
      toast.error(errorText(e));
    }
  };
  const switchable = wordList
    ? !!rules && !!openId && canSwitch(rules, openId)
    : !!openId && openId !== NEW;

  useKeys({
    j: () => setCursor((c) => stepId(ids, c ?? openId, 1)),
    k: () => setCursor((c) => stepId(ids, c ?? openId, -1)),
    Enter: () => (cursor ? open(cursor) : undefined),
    "/": () => searchRef.current?.focus(),
    n: addable ? () => open(NEW) : undefined,
    a: switchable ? () => void toggleActive() : undefined,
  });

  const counts = (id: ListId): number | null => {
    if (!isWordList(id)) return claimLoads[id].data?.length ?? null;
    if (id === wordList && words.data) return words.data.rows.length;
    const names = reference.data?.names?.[id];
    return names ? Object.keys(names).length : null;
  };
  const detail = (() => {
    if (!openId) return <PickHint text={t("pick")} />;
    if (wordList) {
      const row = words.data?.rows.find((r) => r.code === openId);
      if (!words.data || !row) return <PickHint text={t("pick")} />;
      return (
        <WordRowEditor
          key={`${wordList}:${row.code}:${JSON.stringify(row)}`}
          list={wordList}
          rules={words.data}
          row={row}
          onSaved={replaceWord}
        />
      );
    }
    if (list === "claim_types") {
      const type =
        openId === NEW ? null : (types.data?.find((r) => r.code === openId) ?? undefined);
      if (type === undefined) return <PickHint text={t("pick")} />;
      return (
        <ClaimTypeEditor
          key={type ? `${type.code}:${JSON.stringify(type)}` : NEW}
          type={type}
          kinds={kinds.data ?? []}
          codes={(types.data ?? []).map((r) => r.code)}
          onSaved={(saved: ClaimType) => {
            replace(types, saved);
            open(saved.code);
          }}
          onWeightChanged={toTools}
        />
      );
    }
    if (list === "outcomes") {
      const outcome = outcomes.data?.find((r) => r.code === openId);
      if (!outcome) return <PickHint text={t("pick")} />;
      return (
        <OutcomeEditor
          key={`${outcome.code}:${JSON.stringify(outcome)}`}
          outcome={outcome}
          onSaved={(saved: Outcome) => replace(outcomes, saved)}
          onWeightChanged={toTools}
        />
      );
    }
    const kind = openId === NEW ? null : (kinds.data?.find((r) => r.code === openId) ?? undefined);
    if (kind === undefined) return <PickHint text={t("pick")} />;
    return (
      <EvidenceKindEditor
        key={kind ? `${kind.code}:${JSON.stringify(kind)}` : NEW}
        kind={kind}
        codes={(kinds.data ?? []).map((r) => r.code)}
        usedBy={kind ? (usage[kind.code] ?? []) : []}
        onSaved={(saved: EvidenceKind) => {
          replace(kinds, saved);
          open(saved.code);
        }}
        onOpenType={(code) => q.set({ list: "claim_types", id: code })}
      />
    );
  })();

  return (
    <div className="flex flex-col gap-3" data-testid="system-lists">
      <ListChips
        list={list}
        count={counts}
        onPick={(l) => {
          setCursor(null);
          setStatus("all");
          q.set({ list: l, id: null });
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {hasFlag
          ? STATUS.map((s) => (
              <FilterChip
                key={s}
                active={status === s}
                onClick={() => setStatus(s)}
                count={
                  s === "all"
                    ? rows.length
                    : rows.filter((r) => (s === "active") === r.active).length
                }
              >
                {t(`status.${s}`)}
              </FilterChip>
            ))
          : null}
        <span className="flex-1" />
        {addable ? (
          <Button size="sm" onClick={() => open(NEW)} data-testid="lists-new">
            <Icon name="plus" size={14} />
            {list === "claim_types" ? t("newType") : t("newKind")}
            <Kbd className={KBD_ON_RED}>N</Kbd>
          </Button>
        ) : (
          <span className="text-[12px] text-muted" data-testid="lists-fixed-note">
            {wordList ? t("wordsFixed") : t("outcomesFixed")}
          </span>
        )}
      </div>

      {current.error && !current.data ? <ErrorLine error={current.error} /> : null}

      <SplitView
        opened={!!openId}
        onBack={() => open(null)}
        testId="lists-split"
        list={
          <>
            <div className="border-b border-line2 p-2.5">
              <SearchField
                ref={searchRef}
                value={search}
                onChange={setSearch}
                placeholder={t("search")}
                testId="lists-search"
              />
            </div>
            <div
              className="max-h-[70vh] min-h-[320px] flex-1 overflow-y-auto"
              data-testid="lists-list"
            >
              {current.status === "loading" && !current.data ? <ListSkeleton /> : null}
              {current.data && shown.length === 0 ? (
                <div className="p-4">
                  <EmptyState size="sm" title={t("empty")} as="p" />
                </div>
              ) : null}
              {shown.map((r) => {
                const label = labelOf(r);
                const description = describe(r);
                return (
                  <ListRow
                    key={r.code}
                    active={r.code === openId}
                    cursor={r.code === cursor}
                    onClick={() => open(r.code)}
                    dimmed={r.active === false}
                    testId="list-row"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        {label ? (
                          <strong className="truncate text-[13px]">{label}</strong>
                        ) : (
                          <Mono className="truncate text-[12.5px] font-bold text-text">
                            {r.code}
                          </Mono>
                        )}
                        <span className="flex-1" />
                        {r.active === false ? <ActiveChip active={false} /> : null}
                      </span>
                      {label ? (
                        <Mono className="mt-px block truncate text-[11px] text-faint">
                          {r.code}
                        </Mono>
                      ) : null}
                      {description ? (
                        <span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted">
                          {description}
                        </span>
                      ) : null}
                      <RowFacts
                        list={list}
                        row={r}
                        usage={usage}
                        kept={!!rules?.switchable && !canSwitch(rules, r.code)}
                      />
                    </span>
                  </ListRow>
                );
              })}
            </div>
            <ShortcutBar part="lists" />
          </>
        }
        detail={detail}
      />
    </div>
  );
}

/**
 * One line of facts under a row: direction and window of a type, weight of an outcome, use of a
 * kind; for the other lists, whether the app keeps the row on.
 */
function RowFacts({
  list,
  row,
  usage,
  kept,
}: {
  list: ListId;
  row: Row;
  usage: Record<string, string[]>;
  kept: boolean;
}) {
  const t = useTranslations("modSystem.lists");
  const factWords = useOutcomeFact();
  if (isWordList(list)) {
    return kept ? (
      <span className="mt-1 block font-mono text-[10.5px] text-faint">{t("keptShort")}</span>
    ) : null;
  }
  if (list === "claim_types") {
    const r = row as unknown as ClaimType;
    return (
      <span className="mt-1 block font-mono text-[10.5px] text-faint">
        {t(`directions.${r.direction}` as "directions.either")} ·{" "}
        {t("daysShort", { n: r.response_window_days })} · {t("weightShort", { n: r.weight })}
      </span>
    );
  }
  if (list === "outcomes") {
    const r = row as unknown as Outcome;
    return (
      <span className="mt-1 block font-mono text-[10.5px] text-faint">
        {factWords("category", r.category)} · {factWords("set_by", r.set_by)} ·{" "}
        {t("weightShort", { n: r.score_weight })}
        {r.claimant_strike ? ` · ${t("strikeShort")}` : ""}
      </span>
    );
  }
  return (
    <span className="mt-1 block font-mono text-[10.5px] text-faint">
      {t("usedBy", { n: usage[row.code]?.length ?? 0 })}
    </span>
  );
}
