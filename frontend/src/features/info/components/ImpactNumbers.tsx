"use client";

import { useTranslations } from "next-intl";

import { useFormatter } from "@/i18n";
import {
  IMPACT_GROUPS,
  IMPACT_OUTCOMES,
  type Impact,
  type ImpactTile,
  shareOf,
  shownValue,
  tilesOf,
} from "@/lib/impact";
import { useLookupWords } from "@/lib/lookups";
import { cn } from "@/lib/utils";

import { KICKER } from "./parts";

export function ImpactNumbers({
  impact,
  idPrefix = "impact",
}: {
  impact: Impact;
  idPrefix?: string;
}) {
  const t = useTranslations("impact");
  const format = useFormatter();
  const lookups = useLookupWords();

  const shown = (tile: ImpactTile) => {
    const s = shownValue(tile.value(impact), impact.min_count);
    if (s.kind === "hidden")
      return t(tile.unit === "hours" ? "hiddenMedian" : "hidden", { min: s.min });
    if (s.kind === "none") return t("none");
    if (tile.unit === "hours")
      return t("hours", { n: format.number(s.n, { maximumFractionDigits: 1 }) });
    return format.number(s.n);
  };
  const cell = (n: number | null | undefined) => {
    const s = shownValue(n, impact.min_count);
    return s.kind === "value"
      ? format.number(s.n)
      : s.kind === "hidden"
        ? t("hidden", { min: s.min })
        : t("none");
  };
  const typeName = (code: string) =>
    code === "untyped" || code === "other" ? t(`outcomes.${code}`) : (lookups.type(code) ?? code);

  return (
    <div className="flex flex-col gap-4" data-testid={`${idPrefix}-numbers`}>
      {IMPACT_GROUPS.map((group) => (
        <section
          key={group}
          aria-labelledby={`${idPrefix}-${group}`}
          className="rounded-xl border border-line bg-panel px-5 py-4"
          data-group={group}
        >
          <p className={KICKER}>{t(`groups.${group}.kicker`)}</p>
          <h3
            id={`${idPrefix}-${group}`}
            className="m-0 mt-1 font-display text-[18px] font-bold tracking-[-0.01em]"
          >
            {t(`groups.${group}.k`)}
          </h3>
          <p className="m-0 mt-1 text-[13px] leading-[1.55] text-muted">
            {t(`groups.${group}.how`)}
          </p>
          <dl className="m-0 mt-3 grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2.5">
            {tilesOf(group).map((tile) => {
              const share = tile.of ? shareOf(tile.value(impact), tile.of(impact)) : null;
              const counted = tile.value(impact) != null;
              return (
                <div
                  key={tile.key}
                  className="flex flex-col rounded-lg border border-line2 bg-input px-3.5 py-3"
                  data-tile={tile.key}
                >
                  <dt className="order-2 mt-1 text-[12.5px] leading-[1.4] text-text-soft">
                    {t(`tiles.${group}.${tile.key}` as never)}
                  </dt>
                  <dd
                    className={cn(
                      "order-1 m-0",
                      counted
                        ? "font-display text-[22px] leading-none font-bold"
                        : "text-[14px] leading-[1.35] font-semibold text-muted",
                    )}
                  >
                    {shown(tile)}
                  </dd>
                  {share != null ? (
                    <dd className="order-3 m-0 mt-1 font-mono text-[11.5px] text-muted">
                      {t("share", { n: share })}
                    </dd>
                  ) : null}
                </div>
              );
            })}
          </dl>
        </section>
      ))}

      <section
        aria-labelledby={`${idPrefix}-outcomes`}
        className="rounded-xl border border-line bg-panel px-5 py-4"
        data-group="outcomes"
      >
        <p className={KICKER}>{t("groups.outcomes.kicker")}</p>
        <h3
          id={`${idPrefix}-outcomes`}
          className="m-0 mt-1 font-display text-[18px] font-bold tracking-[-0.01em]"
        >
          {t("groups.outcomes.k")}
        </h3>
        <p className="m-0 mt-1 text-[13px] leading-[1.55] text-muted">{t("groups.outcomes.how")}</p>
        {impact.outcomes.length === 0 ? (
          <p
            className="m-0 mt-3 text-[13.5px] text-text-soft"
            data-testid={`${idPrefix}-no-outcomes`}
          >
            {impact.min_count != null
              ? t("outcomes.emptyPublic", { min: impact.min_count })
              : t("outcomes.empty")}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="text-start">
                  <th
                    scope="col"
                    className="py-1.5 pe-3 text-start font-mono text-[11px] font-semibold tracking-[0.08em] text-muted uppercase"
                  >
                    {t("outcomes.type")}
                  </th>
                  {IMPACT_OUTCOMES.map((c) => (
                    <th
                      key={c}
                      scope="col"
                      className="px-2 py-1.5 text-end font-mono text-[11px] font-semibold tracking-[0.08em] text-muted uppercase"
                    >
                      {t(`outcomes.${c}`)}
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="py-1.5 ps-2 text-end font-mono text-[11px] font-semibold tracking-[0.08em] text-muted uppercase"
                  >
                    {t("outcomes.total")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {impact.outcomes.map((row) => (
                  <tr key={row.type} className="border-t border-line2" data-row={row.type}>
                    <th scope="row" className="py-2 pe-3 text-start font-normal">
                      {typeName(row.type)}
                    </th>
                    {IMPACT_OUTCOMES.map((c) => (
                      <td key={c} className="px-2 py-2 text-end font-mono">
                        {cell(row[c])}
                      </td>
                    ))}
                    <td className="py-2 ps-2 text-end font-mono font-bold">{cell(row.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function ImpactHead({ impact }: { impact: Impact }) {
  const t = useTranslations("impact");
  const format = useFormatter();
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "long", year: "numeric" });
  const filed = shownValue(impact.claims_filed, impact.min_count);
  return (
    <div className="flex flex-col gap-1.5" data-testid="impact-head">
      <p className="m-0 font-display text-[17px] font-bold">
        {filed.kind === "value"
          ? t("filed", { n: filed.n })
          : filed.kind === "hidden"
            ? t("filedHidden", { min: filed.min })
            : t("none")}
      </p>
      <p className="m-0 text-[13px] text-muted">
        {impact.since ? t("since", { date: day(impact.since) }) : t("allTime")} ·{" "}
        {t("computed", { date: day(impact.computed_at) })}
      </p>
      <p className="m-0 text-[13px] leading-[1.55] text-text-soft">
        {t("countsOnly")}
        {impact.min_count != null ? ` ${t("minRule", { min: impact.min_count })}` : ""}
      </p>
    </div>
  );
}
