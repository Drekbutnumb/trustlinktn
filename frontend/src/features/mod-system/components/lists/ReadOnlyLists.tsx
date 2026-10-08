"use client";

import { useLocale, useTranslations } from "next-intl";

import { Chip, EmptyState, Mono } from "@/components/ui";
import { useReference } from "@/lib/api";
import { wordIn, type Words } from "@/lib/lookups";

import { isWordList, listOf, type ListId, type WordListId } from "../../data";
import { ErrorLine, ListSkeleton } from "../common";
import { useQueryState } from "../hooks";
import { ListChips } from "./ListChips";
import { useAppLabel, useOutcomeFact, useRowDescription } from "./parts";

/**
 * Listes for a moderator: what the platform uses today, read from the public reference
 * (`GET /reference`): the active rows of the claim lists, every code of the other lists with its
 * words. Changing them is an administrator's work (one line says so).
 */
export function ReadOnlyLists() {
  const t = useTranslations("modSystem.lists");
  const q = useQueryState();
  const list = listOf(q.get("list"));
  const ref = useReference();
  const data = ref.data;
  const count = (id: ListId): number | null => {
    if (!data) return null;
    if (isWordList(id)) return Object.keys(data.names?.[id] ?? {}).length;
    return id === "claim_types"
      ? data.claim_types.length
      : id === "outcomes"
        ? data.claim_outcomes.length
        : data.evidence_kinds.length;
  };
  const n = count(list);
  return (
    <div className="flex flex-col gap-3" data-testid="system-lists-readonly">
      <ListChips list={list} count={count} onPick={(l) => q.set({ list: l })} />
      <p className="m-0 text-[12px] text-muted" data-testid="system-readonly-note">
        {t("readOnly")}
      </p>
      <div className="overflow-clip rounded-xl border border-line bg-panel">
        {ref.error && !data ? <ErrorLine error={ref.error} className="p-4" /> : null}
        {!data && !ref.error ? <ListSkeleton /> : null}
        {data ? (
          <ul className="m-0 list-none divide-y divide-line2 p-0">
            {isWordList(list) ? <WordRows list={list} /> : <ClaimRows list={list} />}
          </ul>
        ) : null}
        {data && n === 0 ? (
          <div className="p-4">
            <EmptyState size="sm" title={t("empty")} as="p" />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The active rows of a claim list (claim types with their evidence, outcomes with their facts). */
function ClaimRows({ list }: { list: Exclude<ListId, WordListId> }) {
  const t = useTranslations("modSystem.lists");
  const data = useReference().data;
  const typeLabel = useAppLabel("claimTypes");
  const factWords = useOutcomeFact();
  const kindLabel = useAppLabel("evidenceKinds");
  const outcomeLabel = useAppLabel("outcomes");
  const describe = useRowDescription();
  if (!data) return null;
  if (list === "claim_types")
    return data.claim_types.map((c) => (
      <li key={c.code} className="flex flex-col gap-1 px-4 py-3">
        <span className="flex flex-wrap items-center gap-2">
          {typeLabel(c.code, c.name) ? (
            <>
              <strong className="text-[13.5px]">{typeLabel(c.code, c.name)}</strong>
              <Mono className="text-[11px] text-faint">{c.code}</Mono>
            </>
          ) : (
            <Mono className="text-[13px] font-bold text-text">{c.code}</Mono>
          )}
          <span className="flex-1" />
          <Chip variant="neutral">{t(`directions.${c.direction}` as "directions.either")}</Chip>
          <Chip variant="neutral">{t("daysShort", { n: c.response_window_days })}</Chip>
        </span>
        <span className="text-[12.5px] text-muted">{describe(c)}</span>
        <span className="flex flex-wrap gap-1.5">
          {c.required_evidence.map((g, i) => (
            <Chip key={i} variant="strong">
              {g.map((k) => kindLabel(k) ?? k).join(" / ")}
            </Chip>
          ))}
          <Chip variant="faint">
            {c.reporter_roles?.length
              ? c.reporter_roles.map((r) => t(`roles.${r}` as "roles.buyer")).join(" · ")
              : t("anyoneShort")}
          </Chip>
        </span>
      </li>
    ));
  if (list === "outcomes")
    return data.claim_outcomes.map((o) => (
      <li key={o.code} className="flex flex-wrap items-center gap-2 px-4 py-3">
        <span className="min-w-0 flex-1">
          <strong className="block text-[13.5px]">{outcomeLabel(o.code, o.name) ?? o.code}</strong>
          <span className="text-[12.5px] text-muted">{describe(o)}</span>
        </span>
        <Mono className="text-[11px] text-faint">
          {factWords("category", o.category)} · {factWords("set_by", o.set_by)} ·{" "}
          {factWords("applies_to", o.applies_to)}
        </Mono>
      </li>
    ));
  return data.evidence_kinds.map((k) => (
    <li key={k.code} className="flex flex-wrap items-center gap-2 px-4 py-3">
      <span className="min-w-0 flex-1">
        <strong className="block text-[13.5px]">{kindLabel(k.code, k.name) ?? k.code}</strong>
        <span className="text-[12.5px] text-muted">{describe(k)}</span>
      </span>
      <Mono className="text-[11px] text-faint">{k.code}</Mono>
    </li>
  ));
}

/** Every code of one of the other lists with its name (and description) in the page's locale. */
function WordRows({ list }: { list: WordListId }) {
  const locale = useLocale();
  const data = useReference().data;
  const names: Record<string, Words> = data?.names?.[list] ?? {};
  const described = data?.descriptions as
    Partial<Record<string, Record<string, Words>>> | undefined;
  const descriptions = described?.[list];
  return Object.keys(names)
    .sort()
    .map((code) => {
      const description = descriptions
        ? (wordIn(descriptions[code], locale) ?? descriptions[code]?.en)
        : null;
      return (
        <li key={code} className="flex flex-wrap items-center gap-2 px-4 py-3">
          <span className="min-w-0 flex-1">
            <strong className="block text-[13.5px]">
              {wordIn(names[code], locale) ?? names[code]?.en ?? code}
            </strong>
            {description ? <span className="text-[12.5px] text-muted">{description}</span> : null}
          </span>
          <Mono className="text-[11px] text-faint">{code}</Mono>
        </li>
      );
    });
}
