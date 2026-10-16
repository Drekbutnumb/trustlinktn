/** The head of "Mes litiges": the four numbers, what moved, the tabs (the back bar and the search are the kit's). */
import { Pressable, View } from "react-native";

import { Segmented, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { TABS, TILES, tileCount, tileSub, type Filter, type Tab } from "../data";
import type { ClaimCounts, ClaimDraft } from "../web/api";

/**
 * The four numbers (the website's tiles); each is a button that shows only that part of the list
 * (as drawn), a second tap shows everything again. A 0 says there is nothing ("rien à répondre").
 */
export function Tiles({
  counts,
  drafts,
  filter,
  onPick,
}: {
  counts: ClaimCounts | null;
  drafts: readonly ClaimDraft[] | null;
  filter: Filter;
  onPick: (filter: Exclude<Filter, "all">) => void;
}) {
  const t = useTranslations("myDisputes");
  const tApp = useTranslations("app.myDisputes");
  const theme = useTheme();
  return (
    <View
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
      accessibilityLabel={t("tilesAria")}
      testID="my-counts"
    >
      {TILES.map((tile) => {
        const n = tileCount(tile.count, counts, drafts);
        const on = filter === tile.filter;
        const hot = tile.hot && !!n;
        return (
          <Pressable
            key={tile.key}
            accessibilityRole="button"
            aria-selected={on}
            onPress={() => onPick(tile.filter)}
            testID={`my-tile-${tile.key}`}
            style={({ pressed }) => ({
              flexBasis: "47%",
              flexGrow: 1,
              minHeight: 88,
              paddingVertical: 12,
              paddingHorizontal: 12,
              gap: 4,
              borderRadius: theme.radii.lg,
              borderWidth: 1,
              borderColor: on
                ? theme.colors.text
                : pressed
                  ? theme.colors.lineHi
                  : theme.colors.line,
              backgroundColor: theme.colors.panel,
              ...(hot ? { borderStartWidth: 3, borderStartColor: theme.colors.red } : null),
            })}
          >
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
              <Text face="display" weight={700} size={26} tone={hot ? "redText" : "text"}>
                {n ?? "—"}
              </Text>
              <Text weight={700} size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
                {t(`tiles.${tile.key}.k`)}
              </Text>
            </View>
            <Text size={12} tone="muted" numberOfLines={2}>
              {tileSub(n) === "zero" ? tApp(`zero.${tile.key}`) : t(`tiles.${tile.key}.sub`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * What moved since the last visit, on one line ("1 litige a bougé depuis votre visite"), and "Vu"
 * (44 px; read as the website's "Tout marquer comme vu").
 */
export function MovedBanner({ n, onSeeAll }: { n: number; onSeeAll: () => void }) {
  const t = useTranslations("myDisputes.moved");
  const tApp = useTranslations("app.myDisputes");
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 48,
        paddingStart: 14,
        paddingEnd: 4,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
      }}
      testID="my-moved"
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.red }} />
      <Text
        weight={600}
        size={13.5}
        numberOfLines={2}
        style={{ flex: 1, minWidth: 0 }}
        accessibilityLabel={`${t("k")} · ${t("text", { n })}`}
      >
        {tApp("movedLine", { n })}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("markAll")}
        onPress={onSeeAll}
        style={({ pressed }) => ({
          minHeight: 44,
          minWidth: 44,
          paddingHorizontal: 12,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: theme.radii.md,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
        testID="my-moved-seen"
      >
        <Text weight={700} size={13.5} tone="redText" numberOfLines={1}>
          {tApp("seen")}
        </Text>
      </Pressable>
    </View>
  );
}

/** The tabs with their counts (the website's tablist, the phone's Segmented). */
export function TabSwitch({
  tab,
  counts,
  store,
  onChange,
}: {
  tab: Tab;
  counts: Record<Tab, number | null>;
  /** A verified store: "Sur moi" reads "Sur ma boutique" (drawing). */
  store: boolean;
  onChange: (tab: Tab) => void;
}) {
  const t = useTranslations("myDisputes.tabs");
  return (
    <Segmented
      testID="my-tabs"
      options={TABS.map((id) => ({
        id,
        label: id === "about" && store ? t("aboutStore") : t(id),
        count: counts[id] ?? undefined,
      }))}
      value={tab}
      onChange={onChange}
    />
  );
}
