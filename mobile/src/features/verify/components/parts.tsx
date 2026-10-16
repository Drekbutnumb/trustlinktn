/**
 * The small pieces of the report (the website's `Block`, `Tile`, `.mark`, `.chip`, `.link`), in the
 * theme's tokens. Kept in the feature: the kit has no "section card with a mono label".
 */
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Card, Icon, Text, type IconName } from "@/components/ui";
import { makeStyles, useTheme, type ThemeColors } from "@/theme";

const useStyles = makeStyles((t) => ({
  head: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 10, rowGap: 2 },
  grid: { gap: 8 },
  gridRow: { flexDirection: "row", gap: 8 },
  tile: {
    flex: 1,
    borderWidth: 1,
    borderColor: t.colors.line,
    borderRadius: t.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  mark: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: t.colors.panel2,
    borderRadius: t.radii.strip,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    minHeight: 26,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderRadius: t.radii.xs,
  },
  kv: { flexDirection: "row", gap: 12, paddingVertical: 7 },
}));

/** A part of the report: a mono label, its Derja aside, the content. */
export function Block({
  k,
  sub,
  children,
  testID,
}: {
  k: string;
  /** The Derja question under the label (as drawn: "Chkoun 9al chnowa ?"). */
  sub?: string;
  children: ReactNode;
  testID?: string;
}) {
  const s = useStyles();
  return (
    <Card testID={testID}>
      <View style={{ gap: 12 }}>
        <View style={s.head}>
          <Text caps tone="faint" weight={600} accessibilityRole="header">
            {k}
          </Text>
          {sub ? (
            <Text size={12} tone="faint" style={{ fontStyle: "italic" }}>
              {sub}
            </Text>
          ) : null}
        </View>
        {children}
      </View>
    </Card>
  );
}

/** A count and what it counts. */
export function Tile({ v, l }: { v: string; l: string }) {
  const s = useStyles();
  return (
    <View style={s.tile}>
      <Text face="display" weight={700} size={20}>
        {v}
      </Text>
      <Text size={12} tone="muted">
        {l}
      </Text>
    </View>
  );
}

/** Counts side by side, `columns` per row, every tile the same width. */
export function TileGrid({ tiles, columns = 2 }: { tiles: readonly { v: string; l: string }[]; columns?: number }) {
  const s = useStyles();
  const rows: { v: string; l: string }[][] = [];
  tiles.forEach((tile, i) => {
    if (i % columns === 0) rows.push([]);
    rows[rows.length - 1].push(tile);
  });
  return (
    <View style={s.grid}>
      {rows.map((row, r) => (
        <View key={r} style={s.gridRow}>
          {row.map((tile, i) => (
            <Tile key={i} v={tile.v} l={tile.l} />
          ))}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`gap-${i}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** The square mark of a store (its initials) or of a number (an icon). */
export function Mark({ text, icon, size = 54 }: { text?: string; icon?: IconName; size?: number }) {
  const s = useStyles();
  return (
    <View style={[s.mark, { width: size, height: size }]} accessibilityElementsHidden importantForAccessibility="no">
      {icon ? (
        <Icon name={icon} size={size * 0.34} strokeWidth={2.2} />
      ) : (
        <Text face="display" weight={700} size={size * 0.33}>
          {text}
        </Text>
      )}
    </View>
  );
}

/** The outlined chip of the report ("Propriétaire vérifié", "privées", "Suivie"). */
export function OutlineChip({
  label,
  icon,
  tone = "muted",
  border = "line",
}: {
  label: string;
  icon?: IconName;
  tone?: keyof ThemeColors;
  border?: keyof ThemeColors;
}) {
  const s = useStyles();
  const t = useTheme();
  return (
    <View style={[s.chip, { borderColor: t.colors[border] }]}>
      {icon ? <Icon name={icon} size={12} tone={tone} strokeWidth={2.4} /> : null}
      <Text size={12} weight={700} tone={tone} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** An underlined text action ("Pourquoi ce niveau", "Revoir ›"), with a 44 px tap area. */
export function TextAction({
  label,
  onPress,
  tone = "text",
  expanded,
  testID,
}: {
  label: string;
  onPress: () => void;
  tone?: keyof ThemeColors;
  expanded?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
      testID={testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 4 })}
    >
      <Text size={13} weight={700} tone={tone} style={{ textDecorationLine: "underline" }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** One fact of the identity sheet: what, then its value. */
export function Fact({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  const s = useStyles();
  return (
    <View style={s.kv}>
      <Text size={13.5} tone="muted" style={{ width: "42%" }}>
        {k}
      </Text>
      <Text size={13.5} face={mono ? "mono" : "sans"} style={{ flex: 1 }}>
        {v}
      </Text>
    </View>
  );
}

/** A dot-led line of "EN BREF". */
export function Bullet({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.colors.text, marginTop: 8 }} />
      <Text size={14.5} lineHeight={22} style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}
