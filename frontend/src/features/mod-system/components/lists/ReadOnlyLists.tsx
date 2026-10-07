"use client";

import { useTranslations } from "next-intl";

import { Chip, EmptyState, Mono } from "@/components/ui";
import { useReference } from "@/lib/api";

import { listOf, LISTS } from "../../data";
import { ErrorLine, FilterChip, ListSkeleton } from "../common";
import { useQueryState } from "../hooks";
import { useAppLabel, useOutcomeFact, useRowDescription } from "./parts";

/**
 * Listes for a moderator: the active rows the platform uses today, read from the public reference
 * (`GET /reference`). Changing them is an administrator's work (one line says so).
 */
export function ReadOnlyLists() {
  const t = useTranslations("modSystem.lists");
  const q = useQueryState();
  const list = listOf(q.get("list"));
  const ref = useReference();
  const typeLabel = useAppLabel("claimTypes");
  const factWords = useOutcomeFact();
  const kindLabel = useAppLabel("evidenceKinds");
  const outcomeLabel = useAppLabel("outcomes");
  const describe = useRowDescription();
  const data = ref.data;
  const counts = {
    claim_types: data?.claim_types.length ?? null,
    outcomes: data?.claim_outcomes.length ?? null,
    evidence_kinds: data?.evidence_kinds.length ?? null,
  };
  return (
    <div className="flex flex-col gap-3" data-testid="system-lists-readonly">
      <div className="flex flex-wrap items-center gap-2">
        {LISTS.map((l) => (
          <FilterChip
            key={l}
            active={list === l}
            onClick={() => q.set({ list: l })}
            count={counts[l]}
          >
            {t(`${l}.title`)}
          </FilterChip>
        ))}
        <span className="flex-1" />
        <span className="text-[12px] text-muted" data-testid="system-readonly-note">
          {t("readOnly")}
        </span>
      </div>
      <div className="overflow-clip rounded-xl border border-line bg-panel">
        {ref.error && !data ? <ErrorLine error={ref.error} className="p-4" /> : null}
        {!data && !ref.error ? <ListSkeleton /> : null}
        {data ? (
          <ul className="m-0 list-none divide-y divide-line2 p-0">
            {list === "claim_types"
              ? data.claim_types.map((c) => (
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
                      <Chip variant="neutral">
                        {t(`directions.${c.direction}` as "directions.either")}
                      </Chip>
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
                          ? c.reporter_roles
                              .map((r) => t(`roles.${r}` as "roles.buyer"))
                              .join(" · ")
                          : t("anyoneShort")}
                      </Chip>
                    </span>
                  </li>
                ))
              : list === "outcomes"
                ? data.claim_outcomes.map((o) => (
                    <li key={o.code} className="flex flex-wrap items-center gap-2 px-4 py-3">
                      <span className="min-w-0 flex-1">
                        <strong className="block text-[13.5px]">
                          {outcomeLabel(o.code, o.name) ?? o.code}
                        </strong>
                        <span className="text-[12.5px] text-muted">{describe(o)}</span>
                      </span>
                      <Mono className="text-[11px] text-faint">
                        {factWords("category", o.category)} · {factWords("set_by", o.set_by)} ·{" "}
                        {factWords("applies_to", o.applies_to)}
                      </Mono>
                    </li>
                  ))
                : data.evidence_kinds.map((k) => (
                    <li key={k.code} className="flex flex-wrap items-center gap-2 px-4 py-3">
                      <span className="min-w-0 flex-1">
                        <strong className="block text-[13.5px]">
                          {kindLabel(k.code, k.name) ?? k.code}
                        </strong>
                        <span className="text-[12.5px] text-muted">{describe(k)}</span>
                      </span>
                      <Mono className="text-[11px] text-faint">{k.code}</Mono>
                    </li>
                  ))}
          </ul>
        ) : null}
        {data &&
        (list === "claim_types"
          ? data.claim_types
          : list === "outcomes"
            ? data.claim_outcomes
            : data.evidence_kinds
        ).length === 0 ? (
          <div className="p-4">
            <EmptyState size="sm" title={t("empty")} as="p" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
