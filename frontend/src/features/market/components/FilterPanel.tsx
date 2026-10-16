"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { getFacets, type CatalogueReference, type Facets } from "../api";
import styles from "../market.module.css";
import { activeChips, togglePair, withoutChip, type ActiveChip, type FilterState } from "../rules";
import type { Labels } from "./labels";

type Names = { fr: string; ar: string; en: string };
export type StoreType = { code: string; name: Names };

const K = "w-[86px] shrink-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase";

function nameOf(n: Names | null | undefined, locale: string, code: string): string {
  return n ? (n[locale as keyof Names] ?? n.fr) : code;
}

/**
 * The filter panel (drawing home-desktop, "Filtres"): rows of chips, one value per row. The rows
 * come from the lists (`GET /reference/catalogue`, `GET /reference/stores`) and, for a category,
 * from what is on sale now (`GET /market/facets`: "Marque", "Stockage", "Matière"…). "Livraison en
 * 48 h" and "livré chez moi" need the governorate of "Livré à".
 */
export function FilterPanel({
  value,
  onChange,
  category,
  reference,
  storeTypes,
  labels,
  hasGovernorate,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
  category: string;
  reference: CatalogueReference | null;
  storeTypes: StoreType[];
  labels: Labels;
  hasGovernorate: boolean;
}) {
  const t = useTranslations("market.filterPanel");
  const tm = useTranslations("market");
  const locale = useLocale();
  const [facets, setFacets] = useState<Facets | null>(null);

  useEffect(() => {
    if (!category) return;
    const c = new AbortController();
    getFacets(category, c.signal).then(setFacets, () => setFacets(null));
    return () => c.abort();
  }, [category]);
  const shown = category && facets?.category === category ? facets : null;

  const chip = (on: boolean, label: string, pick: () => void, key: string, disabled = false) => (
    <button
      key={key}
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={pick}
      className={cn(styles.chip, "h-[30px] px-[11px] text-[12.5px]", disabled && "opacity-50")}
    >
      {label}
    </button>
  );
  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });
  const one = (field: "condition" | "type" | "storeType" | "size" | "colour", code: string) =>
    set({ [field]: value[field] === code ? "" : code });

  const axes = reference?.option_axes ?? [];
  const offered = (codes: string[]) => !category || codes.length === 0 || codes.includes(category);
  const sizeAxes = axes.filter((a) => a.kind === "size" && offered(a.category_codes));
  const colourAxis = axes.find((a) => a.kind === "colour");
  const types = category
    ? (reference?.types ?? []).filter((x) => x.category_code === category)
    : [];

  return (
    <div
      className="flex flex-col gap-2.5 rounded-lg border border-line bg-panel p-3"
      data-testid="market-filters"
    >
      <Row label={tm("condition")}>
        {(reference?.conditions ?? []).map((c) =>
          chip(
            value.condition === c.code,
            labels.condition(c.code),
            () => one("condition", c.code),
            c.code,
          ),
        )}
      </Row>
      {types.length ? (
        <Row label={t("type")}>
          {types.map((x) =>
            chip(
              value.type === x.code,
              nameOf(x.name, locale, x.code),
              () => one("type", x.code),
              x.code,
            ),
          )}
        </Row>
      ) : null}
      {storeTypes.length ? (
        <Row label={t("storeType")}>
          {storeTypes.map((x) =>
            chip(
              value.storeType === x.code,
              nameOf(x.name, locale, x.code),
              () => one("storeType", x.code),
              x.code,
            ),
          )}
        </Row>
      ) : null}
      {sizeAxes.map((a) => (
        <Row key={a.code} label={labels.axis(a.code)}>
          {a.values.map((v) =>
            chip(
              value.size === v.code,
              labels.value(a.code, v.code),
              () => one("size", v.code),
              v.code,
            ),
          )}
        </Row>
      ))}
      {colourAxis ? (
        <Row label={labels.axis(colourAxis.code)}>
          {colourAxis.values.map((v) => (
            <button
              key={v.code}
              type="button"
              aria-pressed={value.colour === v.code}
              aria-label={labels.value(colourAxis.code, v.code)}
              title={labels.value(colourAxis.code, v.code)}
              onClick={() => one("colour", v.code)}
              className={cn(
                styles.dot,
                "size-[22px] cursor-pointer p-0",
                value.colour === v.code && "outline-2 outline-offset-2 outline-text",
              )}
              style={{ background: v.hex ?? undefined }}
            />
          ))}
        </Row>
      ) : null}
      {(shown?.options ?? []).map((o) => (
        <Row key={o.code} label={nameOf(o.name, locale, o.code)}>
          {o.values.map((v) => {
            const pair = `${o.code}:${v.code}`;
            return chip(
              value.options.includes(pair),
              nameOf(v.name, locale, v.code),
              () => set({ options: togglePair(value.options, o.code, v.code) }),
              pair,
            );
          })}
        </Row>
      ))}
      {(shown?.facts ?? []).map((f) => (
        <Row key={f.code} label={nameOf(f.name, locale, f.code)}>
          {f.values.map((v) => {
            const pair = `${f.code}:${v}`;
            return chip(
              value.facts.some((x) => x.toLowerCase() === pair.toLowerCase()),
              v,
              () => set({ facts: togglePair(value.facts, f.code, v) }),
              pair,
            );
          })}
        </Row>
      ))}
      <Row label={t("price")}>
        {(["priceMin", "priceMax"] as const).map((k) => (
          <label key={k} className="flex items-center gap-2 text-[13px]">
            {k === "priceMin" ? t("priceMin") : tm("priceMax")}
            <input
              type="number"
              min={0}
              value={value[k]}
              onChange={(e) => set({ [k]: e.target.value })}
              className="h-9 w-24 rounded-md border border-line bg-input px-2 font-mono text-text"
              data-testid={`filter-${k}`}
            />
            {tm("dt")}
          </label>
        ))}
      </Row>
      <Row label={t("delivery")}>
        {chip(value.fast, t("fast"), () => set({ fast: !value.fast }), "fast", !hasGovernorate)}
        {chip(
          value.delivers || value.fast,
          t("delivers"),
          () => set({ delivers: !value.delivers, fast: value.delivers ? false : value.fast }),
          "delivers",
          !hasGovernorate,
        )}
        {chip(value.inStock, tm("inStock"), () => set({ inStock: !value.inStock }), "inStock")}
        {!hasGovernorate ? <span className="text-[12px] text-muted">{t("needGov")}</span> : null}
      </Row>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={K}>{label}</span>
      {children}
    </div>
  );
}

/** What filters right now, each removable, then "Tout effacer" (drawing: under the categories). */
export function ActiveFilters({
  value,
  onChange,
  labels,
  storeTypes,
  reference,
  onClearAll,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
  labels: Labels;
  storeTypes: StoreType[];
  reference: CatalogueReference | null;
  onClearAll: () => void;
}) {
  const t = useTranslations("market.filterPanel");
  const locale = useLocale();
  const chips = activeChips(value);
  if (chips.length === 0) return null;
  const fieldName = (code: string) => {
    const f = (reference?.fields ?? []).find((x) => x.code === code);
    return f ? nameOf(f.name, locale, code) : code;
  };
  const sizeAxis = (reference?.option_axes ?? []).find(
    (a) => a.kind === "size" && a.values.some((v) => v.code === value.size),
  );
  const label = (c: ActiveChip): string => {
    switch (c.kind) {
      case "condition":
        return t("active.condition", { value: labels.condition(c.value) });
      case "type": {
        const x = (reference?.types ?? []).find((y) => y.code === c.value);
        return nameOf(x?.name, locale, c.value);
      }
      case "storeType": {
        const x = storeTypes.find((y) => y.code === c.value);
        return t("active.storeType", { value: nameOf(x?.name, locale, c.value) });
      }
      case "size":
        return t("active.size", {
          value: sizeAxis ? labels.value(sizeAxis.code, c.value) : c.value,
        });
      case "colour":
        return t("active.colour", { value: labels.value("colour", c.value) });
      case "priceMin":
      case "priceMax":
        return t(`active.${c.kind}`, { value: c.value });
      case "option":
        return `${labels.axis(c.code)} : ${labels.value(c.code, c.label)}`;
      case "fact":
        return `${fieldName(c.code)} : ${c.label}`;
      case "inStock":
      case "delivers":
      case "fast":
        return t(`active.${c.kind}`);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="active-filters">
      {chips.map((c) => (
        <button
          key={`${c.kind}-${c.value}`}
          type="button"
          title={t("remove")}
          onClick={() => onChange(withoutChip(value, c))}
          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line-hi bg-transparent ps-2.5 pe-1.5 text-[12.5px] font-semibold text-text"
          data-testid="active-filter"
        >
          {label(c)}
          <Icon name="close" size={12} strokeWidth={2.8} />
        </button>
      ))}
      <button
        type="button"
        onClick={onClearAll}
        className="border-0 bg-transparent text-[12.5px] font-bold text-text underline underline-offset-[3px]"
      >
        {t("clearAll")}
      </button>
    </div>
  );
}
