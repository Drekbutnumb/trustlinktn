import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Card, Icon, Text, type IconName } from "@/components/ui";
import { makeStyles, useTheme, type ThemeColors } from "@/theme";

import { WATERMARK_REPEAT, ratio as shareOf } from "../data";

export const tokenKey = (token: string) =>
  token
    .replace(/^--/, "")
    .replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;

const useStyles = makeStyles((t) => ({
  head: {
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
    columnGap: 10,
    rowGap: 2,
  },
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
  kv: { flexDirection: "row", gap: 12, paddingVertical: 7 },
  count: {
    minHeight: 26,
    justifyContent: "center",
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: t.colors.line,
    borderRadius: t.radii.xs,
  },
  bar: {
    flex: 1,
    height: 4,
    overflow: "hidden",
    borderRadius: t.radii.bar,
    backgroundColor: t.colors.line2,
  },
}));

export function Block({
  k,
  sub,
  end,
  children,
  testID,
}: {
  k: string;
  sub?: string;
  end?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const s = useStyles();
  return (
    <Card testID={testID}>
      <View style={{ gap: 12 }}>
        <View style={s.head}>
          <Text caps tone="muted" weight={600} accessibilityRole="header">
            {k}
          </Text>
          {sub ? (
            <Text size={12} tone="faint" style={{ fontStyle: "italic" }}>
              {sub}
            </Text>
          ) : null}
          {end ? <View style={{ marginStart: "auto" }}>{end}</View> : null}
        </View>
        {children}
      </View>
    </Card>
  );
}

export function Tile({ v, l, m }: { v: string; l: string; m?: string }) {
  const s = useStyles();
  return (
    <View style={s.tile}>
      <Text face="display" weight={700} size={20}>
        {v}
      </Text>
      <Text size={12} tone="muted">
        {l}
      </Text>
      {m ? (
        <Text size={11.5} tone="faint">
          {m}
        </Text>
      ) : null}
    </View>
  );
}

export function TileGrid({
  tiles,
  columns = 2,
}: {
  tiles: readonly { v: string; l: string; m?: string }[];
  columns?: number;
}) {
  const s = useStyles();
  const rows: { v: string; l: string; m?: string }[][] = [];
  tiles.forEach((tile, i) => {
    if (i % columns === 0) rows.push([]);
    rows[rows.length - 1].push(tile);
  });
  return (
    <View style={s.grid}>
      {rows.map((row, r) => (
        <View key={r} style={s.gridRow}>
          {row.map((tile, i) => (
            <Tile key={i} v={tile.v} l={tile.l} m={tile.m} />
          ))}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`gap-${i}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}

export function Counts({
  items,
  label,
  testID,
}: {
  items: readonly { key: string; text: string }[];
  label: string;
  testID?: string;
}) {
  const s = useStyles();
  if (items.length === 0) return null;
  return (
    <View
      accessibilityLabel={label}
      testID={testID}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
    >
      {items.map((c) => (
        <View key={c.key} style={s.count}>
          <Text size={12} weight={600} tone="textSoft">
            {c.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function BarRow({
  k,
  v,
  part,
  whole,
  color,
}: {
  k: string;
  v: string;
  part: number;
  whole: number;
  color: keyof ThemeColors;
}) {
  const s = useStyles();
  const t = useTheme();
  const share = shareOf(part, whole);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Text size={13.5} tone="muted" style={{ width: "42%" }}>
        {k}
      </Text>
      <View style={s.bar} accessibilityElementsHidden importantForAccessibility="no">
        <View
          style={{
            width: `${Math.round(share * 100)}%`,
            height: "100%",
            borderRadius: t.radii.bar,
            backgroundColor: t.colors[color],
          }}
        />
      </View>
      <View style={{ minWidth: 40, alignItems: "flex-end" }}>
        <Text face="mono" weight={600} size={13}>
          {v}
        </Text>
      </View>
    </View>
  );
}

export function Mark({ text, icon, size = 54 }: { text?: string; icon?: IconName; size?: number }) {
  const s = useStyles();
  return (
    <View
      style={[s.mark, { width: size, height: size }]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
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
      aria-expanded={expanded}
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

export function VerifiedTag({ label, testID }: { label: string; testID?: string }) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 6,
        height: 28,
        paddingStart: 8,
        paddingEnd: 10,
        borderRadius: t.radii.strip,
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        backgroundColor: t.colors.panel2,
      }}
    >
      <Icon name="shieldCheck" size={14} strokeWidth={2.4} tone="redText" />
      <Text size={12.5} weight={700} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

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

export function Bullet({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: t.colors.text,
          marginTop: 8,
        }}
      />
      <Text size={14.5} lineHeight={22} style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

export function Watermark({ text }: { text: string }) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="watermark"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        start: 0,
        end: 0,
        zIndex: 1,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: "170%",
          marginTop: "-12%",
          marginStart: "-35%",
          flexDirection: "row",
          flexWrap: "wrap",
          columnGap: 70,
          rowGap: 54,
          opacity: 0.07,
          transform: [{ rotate: "-24deg" }],
        }}
      >
        {Array.from({ length: WATERMARK_REPEAT }, (_, i) => (
          <Text
            key={i}
            face="mono"
            weight={600}
            size={12}
            style={{ letterSpacing: 1 }}
            numberOfLines={1}
          >
            {text}
          </Text>
        ))}
      </View>
    </View>
  );
}
