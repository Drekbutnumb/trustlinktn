/**
 * The level map on the phone (website `LevelMap`, its phone layout): the owner-badge line, then the
 * outlined box with the levels as a vertical list (each level with its count and what it means,
 * the two branches indented under the level they leave from, the line from grey to red running
 * down to an arrow) and the legend. A tier passed as `currentTier` (the last scan's) breathes and
 * carries the "résultat du scan" tag, as on the website.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Platform, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Polygon, Rect, Stop } from "react-native-svg";

import { Text } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useThresholds } from "@/lib/thresholds";
import { useTheme } from "@/theme";

import {
  colorKey,
  levelRows,
  LIST,
  resultCodeOf,
  type LevelTier,
  type LevelTierCode,
} from "../data";

export interface LevelMapProps {
  /**
   * The tier of the last scan (`SideOut.tier`, e.g. `"corroborated"`, or an alias such as
   * `"under_final_review"`): its dot breathes and carries the "résultat du scan" tag. Unknown codes
   * and `null` mark nothing.
   */
  currentTier?: string | null;
}

export function LevelMap({ currentTier = null }: LevelMapProps) {
  const theme = useTheme();
  const resultCode = resultCodeOf(currentTier);
  return (
    <View testID="level-map" style={{ gap: 12 }}>
      <OwnerBadgeLine />
      <View
        style={{
          borderWidth: 1,
          borderColor: theme.colors.line,
          borderRadius: theme.radii.lg,
          paddingHorizontal: 16,
          paddingTop: 22,
          paddingBottom: 18,
          gap: 18,
        }}
      >
        <LevelList resultCode={resultCode} />
        <LevelLegend />
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- owner badge */

/** The green-dot line: the "Propriétaire vérifié" badge is a separate fact, never a label. */
function OwnerBadgeLine() {
  const theme = useTheme();
  const t = useTranslations("levels");
  return (
    <View testID="level-owner-badge" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: theme.colors.green,
          boxShadow: theme.shadows.greenDot,
        }}
      />
      <Text size={13} weight={600} tone="muted" style={{ flex: 1 }}>
        {t("badge")}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- the list */

function AxisLabel({ children, top = 0 }: { children: string; top?: number }) {
  return (
    <Text
      size={11}
      tone="faint"
      importantForAccessibility="no"
      accessibilityElementsHidden
      style={{
        paddingStart: LIST.dotColumn + 12,
        paddingTop: top,
        textTransform: "uppercase",
        letterSpacing: 0.66,
      }}
    >
      {children}
    </Text>
  );
}

function LevelList({ resultCode }: { resultCode: LevelTierCode | null }) {
  const t = useTranslations("levels");
  return (
    <View testID="level-list">
      <AxisLabel>{t("axis.less")}</AxisLabel>
      <View>
        <Axis />
        <View
          accessibilityRole="list"
          accessibilityLabel={t("title")}
          style={{ paddingBottom: LIST.tail }}
        >
          {levelRows().map((tier) => (
            <LevelRow key={tier.code} tier={tier} result={resultCode === tier.code} />
          ))}
        </View>
      </View>
      <AxisLabel top={8}>{t("axis.more")}</AxisLabel>
    </View>
  );
}

/** The line from the first dot down to the arrow, grey to red (website: line-hi -> red-hi). */
function Axis() {
  const theme = useTheme();
  return (
    <>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          start: LIST.axisStart,
          top: LIST.dotCenterY,
          bottom: 0,
          width: 1.5,
          opacity: 0.85,
        }}
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="levels-axis" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={theme.colors.lineHi} />
              <Stop offset="1" stopColor={theme.colors.redHi} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#levels-axis)" />
        </Svg>
      </View>
      <View
        pointerEvents="none"
        style={{ position: "absolute", start: LIST.axisStart - 4, bottom: 0, opacity: 0.85 }}
      >
        <Svg width={10} height={10} viewBox="0 0 10 10">
          <Polygon points="0,0 10,0 5,10" fill={theme.colors.redHi} />
        </Svg>
      </View>
    </>
  );
}

function LevelRow({ tier, result }: { tier: LevelTier; result: boolean }) {
  const theme = useTheme();
  const t = useTranslations("levels");
  const thresholds = useThresholds();
  const tTiers = useTranslations("tiers");
  const branch = tier.kind === "branch";
  const color = theme.colors[colorKey(tier.color)];
  return (
    <View
      testID={`level-${tier.code}`}
      aria-current={result ? "true" : undefined}
      style={{
        flexDirection: "row",
        gap: 12,
        paddingVertical: 8,
        marginStart: branch ? LIST.dotColumn : 0,
      }}
    >
      {branch ? <BranchConnector /> : null}
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={{
          width: LIST.dotColumn,
          height: LIST.dotColumn,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Halo color={color} breathing={result} />
        <View
          style={{
            width: LIST.dot + 2 * LIST.ring,
            height: LIST.dot + 2 * LIST.ring,
            borderRadius: (LIST.dot + 2 * LIST.ring) / 2,
            borderWidth: LIST.ring,
            borderColor: theme.colors.bg,
            backgroundColor: color,
          }}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2, paddingTop: 3 }}>
        {branch ? (
          <Text size={11} tone="faint" style={{ letterSpacing: 0.44 }}>
            {t(`tiers.${tier.code}.hint`)}
          </Text>
        ) : null}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            columnGap: 8,
            rowGap: 4,
          }}
        >
          <Text size={13} weight={result ? 700 : 600} tone={result ? "text" : "muted"}>
            {tTiers(`${tier.code}.label`)}
          </Text>
          {tier.kind === "main" ? (
            <Text face="mono" size={10.5} tone="faint">
              {t(`tiers.${tier.code}.count`, thresholds)}
            </Text>
          ) : null}
          {result ? <ResultTag label={t("scanResult")} /> : null}
        </View>
        <Text size={12.5} tone="muted" lineHeight={18}>
          {t(`tiers.${tier.code}.text`, thresholds)}
        </Text>
      </View>
    </View>
  );
}

/** The soft disc behind a dot; the scan's result breathes (website `tl-breathe`). */
function Halo({ color, breathing }: { color: string; breathing: boolean }) {
  const theme = useTheme();
  const animate = breathing && !theme.reducedMotion;
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!animate) return;
    const native = Platform.OS !== "web";
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: 1,
          duration: theme.durations.sweep,
          useNativeDriver: native,
        }),
        Animated.timing(v, {
          toValue: 0,
          duration: theme.durations.sweep,
          useNativeDriver: native,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animate, v, theme.durations.sweep]);
  const base = breathing ? 0.28 : 0.14;
  return (
    <Animated.View
      style={{
        position: "absolute",
        width: LIST.halo,
        height: LIST.halo,
        borderRadius: LIST.halo / 2,
        backgroundColor: color,
        opacity: animate ? v.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0.12] }) : base,
        transform: animate
          ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }) }]
          : [],
      }}
    />
  );
}

/** "résultat du scan": the small tag next to the marked tier. */
function ResultTag({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View
      testID="level-scan-result"
      style={{
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.panel2,
        borderRadius: theme.radii.xs,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      <Text size={10.5} weight={700}>
        {label}
      </Text>
    </View>
  );
}

/** Dotted curve from the axis into a branch dot (the drawing's branch, turned vertical). */
function BranchConnector() {
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const w = LIST.connectorWidth;
  const h = LIST.dotCenterY;
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        position: "absolute",
        top: 0,
        start: -(LIST.dotColumn - LIST.axisStart),
        width: w,
        height: h,
        transform: rtl ? [{ scaleX: -1 }] : [],
      }}
    >
      <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <Path
          d={`M0.75,0 C0.75,${h * 0.7} ${w},${h * 0.35} ${w},${h}`}
          fill="none"
          stroke={theme.colors.lineHi}
          strokeWidth={1.5}
          strokeDasharray="4 6"
        />
      </Svg>
    </View>
  );
}

/* ---------------------------------------------------------------- legend */

/**
 * The legend under the hairline: the direction of the list ("vers le bas": the map is a vertical
 * list here), the two branches (their names in the text colour / green) and the reminder that the
 * site shows facts, never a label.
 */
function LevelLegend() {
  const theme = useTheme();
  const t = useTranslations("levels");
  // Both tags in both lines, as on the website (a translation may swap them).
  const tags = {
    b: (chunks: ReactNode) => (
      <Text size={13} weight={700}>
        {chunks}
      </Text>
    ),
    g: (chunks: ReactNode) => (
      <Text size={13} weight={700} tone="green">
        {chunks}
      </Text>
    ),
  };
  return (
    <View
      testID="level-legend"
      style={{ borderTopWidth: 1, borderTopColor: theme.colors.line2, paddingTop: 14, gap: 8 }}
    >
      <Text size={13} weight={500} tone="muted">
        {t("legend.moreVertical")}
      </Text>
      <Text size={13} weight={500} tone="muted">
        {t.rich("legend.contested", tags)}
      </Text>
      <Text size={13} weight={500} tone="muted">
        {t.rich("legend.resolved", tags)}
      </Text>
      <Text size={13} weight={500} tone="muted">
        {t("legend.noLabel")}
      </Text>
    </View>
  );
}
