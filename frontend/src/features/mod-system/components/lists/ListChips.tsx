"use client";

import { useTranslations } from "next-intl";

import { LIST_GROUPS, type ListId } from "../../data";
import { FilterChip } from "../common";

/**
 * The lists of "Listes" as chips, one line per group (litiges, communautés, boutiques, équipe et
 * identités) with its small title; the chosen list is pressed. `count` null = not known yet.
 */
export function ListChips({
  list,
  count,
  onPick,
}: {
  list: ListId;
  count: (id: ListId) => number | null;
  onPick: (id: ListId) => void;
}) {
  const t = useTranslations("modSystem.lists");
  return (
    <div className="flex flex-col gap-2" data-testid="lists-groups">
      {LIST_GROUPS.map((g) => (
        <div
          key={g.id}
          role="group"
          aria-label={t(`groups.${g.id}`)}
          className="flex flex-wrap items-center gap-2"
          data-testid={`lists-group-${g.id}`}
        >
          <span className="w-[136px] shrink-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase max-[640px]:w-full">
            {t(`groups.${g.id}`)}
          </span>
          {g.lists.map((l: ListId) => (
            <FilterChip
              key={l}
              active={list === l}
              onClick={() => onPick(l)}
              count={count(l)}
              testId={`lists-${l}`}
            >
              {t(`${l}.title`)}
            </FilterChip>
          ))}
        </div>
      ))}
    </div>
  );
}
