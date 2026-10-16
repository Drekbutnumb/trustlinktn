/**
 * The Marché's small sheets: the phone's form of the website's selects ("Livré à", "Toutes les
 * catégories", the sort buttons) and of the photo search's file button. "Filtres" has its own file
 * (Filters.tsx).
 */
import { Pressable, View } from "react-native";

import { Divider, Icon, Label, ListRow, Sheet, Text } from "@/components/ui";
import { groupGovernorates } from "@/lib/governorates";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { PHOTO_SOURCES } from "../data";
import type { Governorate } from "../hooks";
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

/** "Livré à": "Choisir" (none: no totals, the account forgets it), then the 24 governorates in
 * their seven regions. */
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
  const pick = (code: string) => {
    onPick(code);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("deliveredTo")} testID="governorate-sheet">
      <PickRow testID="gov-none" label={t("pickGov")} on={value === ""} onPress={() => pick("")} />
      {groupGovernorates(governorates).map((g) => (
        <View key={g.key} style={{ gap: 2 }}>
          <Label>{t(`regions.${g.key}`)}</Label>
          {g.rows.map((r) => (
            <PickRow
              key={r.code}
              testID={`gov-${r.code}`}
              label={govName(r.code)}
              on={value === r.code}
              onPress={() => pick(r.code)}
            />
          ))}
        </View>
      ))}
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
  const pick = (code: string) => {
    onPick(code);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("allCategories", { n: categories.length })}>
      <View style={{ gap: 2 }}>
        <PickRow label={t("all")} on={value === ""} onPress={() => pick("")} />
        {categories.map((c) => (
          <PickRow
            key={c.code}
            label={labels.category(c.code)}
            on={value === c.code}
            onPress={() => pick(c.code)}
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

/**
 * "Nouveautés ▾": the order of the products (the website's sort buttons): newest, price, the
 * stores I follow (signed in). Neutral sorts only: never "recommended", nothing paid.
 */
export function SortSheet<S extends string>({
  open,
  onClose,
  sorts,
  value,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  sorts: readonly S[];
  value: S;
  onPick: (sort: S) => void;
}) {
  const t = useTranslations("market");
  return (
    <Sheet open={open} onClose={onClose} title={t("sortAria")} testID="market-sort-sheet">
      <View style={{ gap: 2 }}>
        {sorts.map((s) => (
          <PickRow
            key={s}
            testID={`sort-${s}`}
            label={t(`sorts.${s}` as never)}
            on={value === s}
            onPress={() => {
              onPick(s);
              onClose();
            }}
          />
        ))}
      </View>
    </Sheet>
  );
}
