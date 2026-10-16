/**
 * "Filtres" (the website's FilterPanel, drawing home-desktop) as a sheet: rows of pills, one value
 * per row. The rows come from the lists (`GET /reference/catalogue`, `GET /reference/stores`) and,
 * for a category, from what is on sale now (`GET /market/facets`: "Marque", "Stockage"…).
 * "Livraison en 48 h" and "livré chez moi" need the governorate of "Livré à". Under the categories,
 * what filters right now as removable chips, then "Tout effacer".
 */
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Button, Icon, Input, Label, Pill, Sheet, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { getFacets, type Facets } from "../api";
import type { MarketReference } from "../hooks";
import { cleanPrice, factPicked } from "../logic";
import {
  activeChips,
  NO_FILTERS,
  togglePair,
  withoutChip,
  type ActiveChip,
  type FilterState,
} from "../web/rules";
import { ColourDot } from "./parts";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Label>{label}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {children}
      </View>
    </View>
  );
}

type Field = "condition" | "type" | "storeType" | "size" | "colour";

export function FiltersSheet({
  open,
  onClose,
  value,
  onChange,
  category,
  market,
  hasGovernorate,
}: {
  open: boolean;
  onClose: () => void;
  value: FilterState;
  onChange: (next: FilterState) => void;
  category: string;
  market: MarketReference;
  hasGovernorate: boolean;
}) {
  const t = useTranslations("market.filterPanel");
  const tm = useTranslations("market");
  const common = useTranslations("common.actions");
  const { reference, labels, storeTypes, nameOf } = market;
  const [facets, setFacets] = useState<Facets | null>(null);

  useEffect(() => {
    if (!category) return;
    const c = new AbortController();
    getFacets(category, c.signal).then(setFacets, () => setFacets(null));
    return () => c.abort();
  }, [category]);
  const shown = category && facets?.category === category ? facets : null;

  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });
  const one = (field: Field, code: string) => set({ [field]: value[field] === code ? "" : code });

  const axes = reference?.option_axes ?? [];
  const offered = (codes: string[]) => !category || codes.length === 0 || codes.includes(category);
  const sizeAxes = axes.filter((a) => a.kind === "size" && offered(a.category_codes));
  const colourAxis = axes.find((a) => a.kind === "colour");
  const types = category
    ? (reference?.types ?? []).filter((x) => x.category_code === category)
    : [];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={tm("filters")}
      testID="market-filters"
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            label={t("clearAll")}
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => onChange(NO_FILTERS)}
          />
          <Button label={common("close")} style={{ flex: 1 }} onPress={onClose} />
        </View>
      }
    >
      <Row label={tm("condition")}>
        {(reference?.conditions ?? []).map((c) => (
          <Pill
            key={c.code}
            label={labels.condition(c.code)}
            on={value.condition === c.code}
            onPress={() => one("condition", c.code)}
          />
        ))}
      </Row>
      {types.length ? (
        <Row label={t("type")}>
          {types.map((x) => (
            <Pill
              key={x.code}
              label={nameOf(x.name, x.code)}
              on={value.type === x.code}
              onPress={() => one("type", x.code)}
            />
          ))}
        </Row>
      ) : null}
      {storeTypes.length ? (
        <Row label={t("storeType")}>
          {storeTypes.map((x) => (
            <Pill
              key={x.code}
              label={nameOf(x.name, x.code)}
              on={value.storeType === x.code}
              onPress={() => one("storeType", x.code)}
            />
          ))}
        </Row>
      ) : null}
      {sizeAxes.map((a) => (
        <Row key={a.code} label={labels.axis(a.code)}>
          {a.values.map((v) => (
            <Pill
              key={v.code}
              mono
              label={labels.value(a.code, v.code)}
              on={value.size === v.code}
              onPress={() => one("size", v.code)}
            />
          ))}
        </Row>
      ))}
      {colourAxis ? (
        <Row label={labels.axis(colourAxis.code)}>
          {colourAxis.values.map((v) => {
            const on = value.colour === v.code;
            return (
              <Pressable
                key={v.code}
                accessibilityRole="button"
                accessibilityLabel={labels.value(colourAxis.code, v.code)}
                aria-selected={on}
                onPress={() => one("colour", v.code)}
                style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
              >
                <ColourDot hex={v.hex} size={22} on={on} />
              </Pressable>
            );
          })}
        </Row>
      ) : null}
      {(shown?.options ?? []).map((o) => (
        <Row key={o.code} label={nameOf(o.name, o.code)}>
          {o.values.map((v) => (
            <Pill
              key={v.code}
              label={nameOf(v.name, v.code)}
              on={value.options.includes(`${o.code}:${v.code}`)}
              onPress={() => set({ options: togglePair(value.options, o.code, v.code) })}
            />
          ))}
        </Row>
      ))}
      {(shown?.facts ?? []).map((f) => (
        <Row key={f.code} label={nameOf(f.name, f.code)}>
          {f.values.map((v) => (
            <Pill
              key={v}
              label={v}
              on={factPicked(value.facts, `${f.code}:${v}`)}
              onPress={() => set({ facts: togglePair(value.facts, f.code, v) })}
            />
          ))}
        </Row>
      ))}
      <View style={{ gap: 8 }}>
        <Label>{t("price")}</Label>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {(["priceMin", "priceMax"] as const).map((k) => (
            <View key={k} style={{ flex: 1 }}>
              <Input
                label={`${k === "priceMin" ? t("priceMin") : tm("priceMax")} (${tm("dt")})`}
                value={value[k]}
                onChangeText={(s) => set({ [k]: cleanPrice(s) })}
                keyboardType="decimal-pad"
                mono
                testID={`filter-${k}`}
              />
            </View>
          ))}
        </View>
      </View>
      <Row label={t("delivery")}>
        <Pill
          label={t("fast")}
          on={value.fast}
          disabled={!hasGovernorate}
          onPress={() => set({ fast: !value.fast })}
        />
        <Pill
          label={t("delivers")}
          on={value.delivers || value.fast}
          disabled={!hasGovernorate}
          onPress={() =>
            set({ delivers: !value.delivers, fast: value.delivers ? false : value.fast })
          }
        />
        <Pill
          label={tm("inStock")}
          on={value.inStock}
          onPress={() => set({ inStock: !value.inStock })}
        />
      </Row>
      {!hasGovernorate ? (
        <Text size={12.5} tone="muted">
          {t("needGov")}
        </Text>
      ) : null}
    </Sheet>
  );
}

/** What filters right now, each removable, then "Tout effacer" (drawing: under the categories). */
export function ActiveFilters({
  value,
  onChange,
  market,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
  market: MarketReference;
}) {
  const t = useTranslations("market.filterPanel");
  const theme = useTheme();
  const { reference, labels, storeTypes, nameOf } = market;
  const chips = activeChips(value);
  if (chips.length === 0) return null;
  /** One chip's words (the website's ActiveFilters labels). */
  const label = (c: ActiveChip): string => {
    switch (c.kind) {
      case "condition":
        return t("active.condition", { value: labels.condition(c.value) });
      case "type": {
        const x = (reference?.types ?? []).find((y) => y.code === c.value);
        return nameOf(x?.name, c.value);
      }
      case "storeType": {
        const x = storeTypes.find((y) => y.code === c.value);
        return t("active.storeType", { value: nameOf(x?.name, c.value) });
      }
      case "size": {
        const axis = (reference?.option_axes ?? []).find(
          (a) => a.kind === "size" && a.values.some((v) => v.code === value.size),
        );
        return t("active.size", { value: axis ? labels.value(axis.code, c.value) : c.value });
      }
      case "colour":
        return t("active.colour", { value: labels.value("colour", c.value) });
      case "priceMin":
      case "priceMax":
        return t(`active.${c.kind}`, { value: c.value });
      case "option":
        return `${labels.axis(c.code)} : ${labels.value(c.code, c.label)}`;
      case "fact": {
        const f = (reference?.fields ?? []).find((x) => x.code === c.code);
        return `${nameOf(f?.name, c.code)} : ${c.label}`;
      }
      case "inStock":
      case "delivers":
      case "fast":
        return t(`active.${c.kind}`);
    }
  };
  return (
    <ScrollView
      horizontal
      testID="active-filters"
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ alignItems: "center", gap: 6 }}
    >
      {chips.map((c) => (
        <Pressable
          key={`${c.kind}-${c.value}`}
          testID="active-filter"
          accessibilityRole="button"
          accessibilityLabel={`${label(c)} · ${t("remove")}`}
          hitSlop={{ top: 6, bottom: 6 }}
          onPress={() => onChange(withoutChip(value, c))}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 32,
            paddingStart: 11,
            paddingEnd: 8,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            borderRadius: theme.radii.pill,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <Text size={12.5} weight={600}>
            {label(c)}
          </Text>
          <Icon name="close" size={12} />
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        hitSlop={{ top: 12, bottom: 12 }}
        onPress={() => onChange(NO_FILTERS)}
        style={{ paddingHorizontal: 6 }}
      >
        <Text size={12.5} weight={700} style={{ textDecorationLine: "underline" }}>
          {t("clearAll")}
        </Text>
      </Pressable>
    </ScrollView>
  );
}
