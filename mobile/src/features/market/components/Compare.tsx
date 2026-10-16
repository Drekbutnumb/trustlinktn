/**
 * "Comparer" (the website's Compare.tsx, drawing home-desktop): up to three products of the grid,
 * the tray at the bottom while picking (a thumbnail tapped takes it off, "Vider", "Comparer"), then
 * their facts side by side in a sheet: one column per product, one row per fact. Nothing is ranked.
 */
import { Pressable, View } from "react-native";

import { ProductPhoto } from "@/components/brand";
import { Button, Kicker, Label, Sheet, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { Card } from "../api";
import { COMPARE_ROWS } from "../data";
import { compareValue } from "../logic";
import { COMPARE_MAX } from "../web/rules";
import type { Labels } from "../web/components/labels";
import { useLevelName } from "./StoreLine";

/** The tray (the Marché's footer while products are picked). */
export function CompareTray({
  cards,
  onRemove,
  onClear,
  onOpen,
}: {
  cards: Card[];
  onRemove: (id: string) => void;
  onClear: () => void;
  onOpen: () => void;
}) {
  const t = useTranslations("market.compare");
  const theme = useTheme();
  if (cards.length === 0) return null;
  return (
    <View testID="compare-tray" accessibilityLabel={t("title")} style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Kicker tone="muted">{t("k")}</Kicker>
        <Text size={12.5} tone="muted">
          {t("hint", { n: cards.length, max: COMPARE_MAX })}
        </Text>
        <View style={{ flex: 1 }} />
        {cards.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={t("remove", { name: c.name })}
            onPress={() => onRemove(c.id)}
            style={{
              width: 44,
              height: 44,
              overflow: "hidden",
              borderWidth: 1,
              borderColor: theme.colors.lineHi,
              borderRadius: theme.radii.sm,
            }}
          >
            <ProductPhoto
              url={c.photos[0]?.thumb_url ?? c.photos[0]?.url}
              seed={c.id + 0}
              category={c.category_code}
              style={{ flex: 1 }}
            />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button label={t("clear")} variant="secondary" onPress={onClear} />
        <Button
          testID="compare-open"
          label={t("open")}
          disabled={cards.length < 2}
          style={{ flex: 1 }}
          onPress={onOpen}
        />
      </View>
    </View>
  );
}

/** The table, in a sheet: the photos and names, then each fact's row, "Voir le produit". */
export function CompareSheet({
  open,
  cards,
  labels,
  onClose,
  onOpen,
}: {
  open: boolean;
  cards: Card[];
  labels: Labels;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("market.compare");
  const locale = useLocale();
  const level = useLevelName();
  const theme = useTheme();
  const cell = (i: number) => ({
    flex: 1,
    minWidth: 0,
    paddingStart: i > 0 ? 8 : 0,
    borderStartWidth: i > 0 ? 1 : 0,
    borderStartColor: theme.colors.line2,
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("title")}
      testID="compare-table"
      footer={
        <View style={{ flexDirection: "row", gap: 8 }}>
          {cards.map((c) => (
            <Button
              key={c.id}
              label={t("see")}
              variant="secondary"
              size="sm"
              accessibilityLabel={`${t("see")} · ${c.name}`}
              style={{ flex: 1, minWidth: 0 }}
              onPress={() => onOpen(c.id)}
            />
          ))}
        </View>
      }
    >
      <Text size={12.5} tone="muted">
        {t("sub")}
      </Text>
      <View style={{ flexDirection: "row" }}>
        {cards.map((c, i) => (
          <View key={c.id} style={[cell(i), { gap: 6 }]}>
            <View style={{ aspectRatio: 4 / 3, overflow: "hidden", borderRadius: theme.radii.md }}>
              <ProductPhoto
                url={c.photos[0]?.thumb_url ?? c.photos[0]?.url}
                seed={c.id + 0}
                category={c.category_code}
                style={{ flex: 1 }}
              />
            </View>
            <Text
              size={13.5}
              weight={700}
              numberOfLines={2}
              lineHeight={17}
              style={{ minHeight: 34 }}
            >
              {c.name}
            </Text>
          </View>
        ))}
      </View>
      {COMPARE_ROWS.map((row) => (
        <View
          key={row}
          style={{
            gap: 5,
            borderTopWidth: 1,
            borderTopColor: theme.colors.line2,
            paddingTop: 9,
          }}
        >
          <Label>{t(`rows.${row}`)}</Label>
          <View style={{ flexDirection: "row" }}>
            {cards.map((c, i) => (
              <View key={c.id} style={cell(i)}>
                <Text size={13.5} weight={600}>
                  {compareValue(row, c, {
                    t: (k, v) => t(k as "dt", v as never),
                    labels,
                    level,
                    locale,
                  })}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </Sheet>
  );
}
