/** The head of "Mes litiges": the four numbers, what moved, the tabs (the back bar and the search are the kit's). */
import { Pressable, View } from "react-native";

import { Segmented, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { TABS, TILES, tileCount, type Filter, type Tab } from "../data";
import type { ClaimCounts, ClaimDraft } from "../web/api";

/** The four numbers (the website's tiles); a tap shows only that part of the list (as drawn). */
export function Tiles({
  counts,
  drafts,
  filter,
  onPick,
}: {
  counts: ClaimCounts | null;
  drafts: readonly ClaimDraft[] | null;
  filter: Filter;
  onPick: (filter: Filter) => void;
}) {
  const t = useTranslations("myDisputes.tiles");
  const theme = useTheme();
  const tiles = TILES.map((tile) => ({ ...tile, n: tileCount(tile.id, counts, drafts) }));
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }} testID="my-counts">
      {tiles.map((tile) => {
        const on = filter === tile.filter;
        const hot = tile.hot && !!tile.n;
        return (
          <Pressable
            key={tile.id}
            accessibilityRole="button"
            aria-selected={on}
            onPress={() => onPick(on ? "all" : tile.filter)}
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
                {tile.n ?? "—"}
              </Text>
              <Text weight={700} size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
                {t(`${tile.id}.k`)}
              </Text>
            </View>
            <Text size={12} tone="muted" numberOfLines={2}>
              {t(`${tile.id}.sub`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "Depuis votre dernière visite": how many moved, and "Tout marquer comme vu". */
export function MovedBanner({ n, onSeeAll }: { n: number; onSeeAll: () => void }) {
  const t = useTranslations("myDisputes.moved");
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
      }}
      testID="my-moved"
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.red }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text weight={700} size={13.5}>
          {t("k")}
        </Text>
        <Text size={13} tone="muted">
          {t("text", { n })}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={onSeeAll}
        hitSlop={8}
        style={{ minHeight: 44, maxWidth: 128, justifyContent: "center" }}
        testID="my-moved-seen"
      >
        <Text weight={700} size={13} numberOfLines={2}>
          {t("markAll")}
        </Text>
      </Pressable>
    </View>
  );
}

/** The tabs with their counts (the website's tablist, the phone's Segmented). */
export function TabSwitch({
  tab,
  counts,
  onChange,
}: {
  tab: Tab;
  counts: Record<Tab, number>;
  onChange: (tab: Tab) => void;
}) {
  const t = useTranslations("myDisputes.tabs");
  return (
    <Segmented
      testID="my-tabs"
      options={TABS.map((id) => ({ id, label: t(id), count: counts[id] }))}
      value={tab}
      onChange={onChange}
    />
  );
}
