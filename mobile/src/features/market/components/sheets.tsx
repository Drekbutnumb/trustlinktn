/**
 * The Marché's sheets: the phone's form of the website's inline panels and selects ("Livré à",
 * "Filtres", "Toutes les catégories", the photo search's source).
 */
import { Pressable, View } from "react-native";

import {
  Button,
  Divider,
  Icon,
  Input,
  Label,
  ListRow,
  Pill,
  Sheet,
  SwitchRow,
  Text,
} from "@/components/ui";
import { groupGovernorates } from "@/lib/governorates";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { CONDITIONS, PHOTO_SOURCES } from "../data";
import type { Governorate } from "../hooks";
import { cleanPrice } from "../logic";
import type { Labels } from "../web/components/labels";

/** A row of a picking list: the name, a check on the chosen one. */
function PickRow({
  label,
  on,
  onPress,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      aria-selected={on}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 46,
        paddingHorizontal: 12,
        borderRadius: t.radii.md,
        backgroundColor: on ? t.colors.panel2 : pressed ? t.colors.panel2 : "transparent",
      })}
    >
      <Text size={15} weight={on ? 700 : 500} style={{ flex: 1 }}>
        {label}
      </Text>
      {on ? <Icon name="check" size={16} tone="redText" /> : null}
    </Pressable>
  );
}

/** "Livré à": the 24 governorates in their seven regions. */
export function GovernorateSheet({
  open,
  onClose,
  governorates,
  value,
  govName,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  governorates: Governorate[];
  value: string;
  govName: (code: string) => string;
  onPick: (code: string) => void;
}) {
  const t = useTranslations("market");
  return (
    <Sheet open={open} onClose={onClose} title={t("deliveredTo")} testID="governorate-sheet">
      {groupGovernorates(governorates).map((g) => (
        <View key={g.key} style={{ gap: 2 }}>
          <Label>{t(`regions.${g.key}`)}</Label>
          {g.rows.map((r) => (
            <PickRow
              key={r.code}
              testID={`gov-${r.code}`}
              label={govName(r.code)}
              on={value === r.code}
              onPress={() => {
                onPick(r.code);
                onClose();
              }}
            />
          ))}
        </View>
      ))}
    </Sheet>
  );
}

export interface Filters {
  condition: string;
  priceMax: string;
  inStock: boolean;
}

/** "Filtres": the condition, the highest price, in stock only. They apply as they change. */
export function FiltersSheet({
  open,
  onClose,
  value,
  onChange,
  labels,
}: {
  open: boolean;
  onClose: () => void;
  value: Filters;
  onChange: (next: Filters) => void;
  labels: Labels;
}) {
  const t = useTranslations("market");
  const common = useTranslations("common.actions");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("filters")}
      testID="market-filters"
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            label={t("clear")}
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => onChange({ condition: "", priceMax: "", inStock: false })}
          />
          <Button label={common("close")} style={{ flex: 1 }} onPress={onClose} />
        </View>
      }
    >
      <View style={{ gap: 8 }}>
        <Label>{t("condition")}</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {CONDITIONS.map((c) => (
            <Pill
              key={c}
              label={labels.condition(c)}
              on={value.condition === c}
              onPress={() => onChange({ ...value, condition: value.condition === c ? "" : c })}
            />
          ))}
        </View>
      </View>
      <Input
        label={`${t("priceMax")} (${t("dt")})`}
        value={value.priceMax}
        onChangeText={(s) => onChange({ ...value, priceMax: cleanPrice(s) })}
        keyboardType="decimal-pad"
        mono
        testID="price-max"
      />
      <SwitchRow
        label={t("inStock")}
        value={value.inStock}
        onChange={(on) => onChange({ ...value, inStock: on })}
      />
    </Sheet>
  );
}

/** "Toutes les catégories": every category of the catalogue, "Tout" first. */
export function CategoriesSheet({
  open,
  onClose,
  categories,
  value,
  labels,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  categories: { code: string }[];
  value: string;
  labels: Labels;
  onPick: (code: string) => void;
}) {
  const t = useTranslations("market");
  return (
    <Sheet open={open} onClose={onClose} title={t("allCategories", { n: categories.length })}>
      <View style={{ gap: 2 }}>
        <PickRow
          label={t("all")}
          on={value === ""}
          onPress={() => {
            onPick("");
            onClose();
          }}
        />
        {categories.map((c) => (
          <PickRow
            key={c.code}
            label={labels.category(c.code)}
            on={value === c.code}
            onPress={() => {
              onPick(c.code);
              onClose();
            }}
          />
        ))}
      </View>
    </Sheet>
  );
}

/** "Chercher avec une photo": take one with the camera, or choose one on the phone. */
export function PhotoSourceSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (source: (typeof PHOTO_SOURCES)[number]["id"]) => void;
}) {
  const t = useTranslations("market.photo");
  const app = useTranslations("app.market.photoFrom");
  return (
    <Sheet open={open} onClose={onClose} title={t("aria")}>
      <View>
        {PHOTO_SOURCES.map((s, i) => (
          <View key={s.id}>
            {i > 0 ? <Divider inset={44} /> : null}
            <ListRow
              icon={s.icon}
              title={app(s.id)}
              testID={`photo-${s.id}`}
              onPress={() => {
                onClose();
                onPick(s.id);
              }}
            />
          </View>
        ))}
      </View>
    </Sheet>
  );
}
