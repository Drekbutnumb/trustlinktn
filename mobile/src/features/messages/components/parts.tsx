/**
 * Small pieces of the Messages screens (the drawing's marks, made of tokens): the ticket's
 * perforation, the tinted tile, the thumb and the other side's badge, the verified tag, the order's
 * rail, a key / value row, the dotted background of the flow, the signed-out screen. The dashed
 * line, the price tag, the product photo and the buttons come from the kit and the brand pieces.
 */
import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Pattern, Rect } from "react-native-svg";

import { ProductPhoto } from "@/components/brand";
import { BackButton, Button, DashedLine, EmptyState, Icon, Screen, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { tintTokens } from "../logic";
import { RAIL } from "../web/data";
import { initials, stepState } from "../web/rules";

/* ---------------------------------------------------------------- lines */

/** The slip's perforation: a dashed line with a notch on each side (drawing `.ms-perf`). */
export function Perf({
  inset = 14,
  notch = "paper",
}: {
  inset?: number;
  notch?: keyof ThemeColors;
}) {
  const t = useTheme();
  const hole: ViewStyle = {
    position: "absolute",
    top: -8,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.colors.lineHi,
    backgroundColor: t.colors[notch],
  };
  return (
    <View style={{ marginHorizontal: -inset, marginVertical: 12 }} pointerEvents="none">
      <DashedLine />
      <View style={[hole, { start: -9 }]} />
      <View style={[hole, { end: -9 }]} />
    </View>
  );
}

/* ---------------------------------------------------------------- tints, thumbs, badges */

/** A tinted square (the store's colour, the product placeholder): the base lit from the top corner. */
export function TintTile({
  seed,
  size,
  radius,
  children,
}: {
  seed: string;
  size: number;
  radius?: number;
  children?: ReactNode;
}) {
  const t = useTheme();
  const tint = tintTokens(seed);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius ?? t.radii.tile,
        backgroundColor: t.colors[tint.deep],
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: -size * 0.35,
          start: -size * 0.35,
          width: size * 1.15,
          height: size * 1.15,
          borderRadius: size,
          backgroundColor: t.colors[tint.base],
          opacity: 0.9,
        }}
      />
      {children}
    </View>
  );
}

/**
 * The conversation's thumb (the website's ProductPhoto with its icon): the product photo, or a
 * quiet placeholder (the second surface) with a box (an order) or a tag (a question), so a row has
 * one colour code only (red, for unread).
 */
export function Thumb({
  url,
  seed,
  order,
  size = 42,
}: {
  url?: string | null;
  seed: string;
  order: boolean;
  size?: number;
}) {
  const t = useTheme();
  if (url) return <ProductPhoto url={url} seed={seed} size={size} radius={t.radii.tile} />;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: t.colors.line,
        backgroundColor: t.colors.panel2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon
        name={order ? "box" : "tag"}
        size={Math.min(24, size * 0.46)}
        strokeWidth={1.6}
        tone="muted"
      />
    </View>
  );
}

/** The other side's round badge on the thumb: its initials on the second surface (store or buyer). */
export function PartyBadge({
  name,
  size = 22,
}: {
  name: string;
  /** A store or a buyer (both drawn the same way: one colour code per row). */
  store?: boolean;
  /** Kept for the callers: the badge no longer takes a tint. */
  seed?: string;
  size?: number;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: t.colors.bg,
        backgroundColor: t.colors.panel2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text face="display" weight={700} size={size * 0.4} tone="text" lineHeight={size * 0.5}>
        {initials(name)}
      </Text>
    </View>
  );
}

/**
 * A store's verified tag (website `VerifiedTag`): "Vérifiée" on a filled chip, "Vérifiée sur
 * TrustLinkTN" (born here) on a dashed one.
 */
export function VerifiedTag({ kind }: { kind: "social" | "native" }) {
  const t = useTheme();
  const tr = useTranslations("messages");
  return (
    <View
      style={{
        alignSelf: "flex-start",
        height: 22,
        justifyContent: "center",
        paddingStart: 8,
        paddingEnd: 10,
        borderRadius: 11,
        borderWidth: kind === "native" ? 1.5 : 1,
        borderStyle: kind === "native" ? "dashed" : "solid",
        borderColor: t.colors.lineHi,
        backgroundColor: kind === "native" ? "transparent" : t.colors.panel2,
      }}
    >
      <Text size={11} weight={700} numberOfLines={1}>
        {tr(`tag.${kind}`)}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- the rail */

/** A rail node: done (filled), current (ringed), to come (grey). */
export function Node({ st, size = 12 }: { st: 0 | 1 | 2; size?: number }) {
  const t = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: st === 2 ? t.colors.stepBlue : st === 1 ? t.colors.bg : t.colors.lineHi,
        borderWidth: st === 1 ? Math.max(2, size / 4) : 0,
        borderColor: t.colors.stepBlue,
      }}
    />
  );
}

/** The order's five steps under the conversation's head (drawing `.ms-rail`). */
export function Rail({ step }: { step: number }) {
  const t = useTheme();
  const tr = useTranslations("messages");
  const lineOf = (st: number) => (st ? t.colors.stepBlue : t.colors.lineHi);
  return (
    <View
      style={{ flexDirection: "row" }}
      accessible
      accessibilityLabel={
        step >= 0 ? tr("railAria", { step: tr(`rail.${RAIL[step]}`) }) : undefined
      }
    >
      {RAIL.map((s, i) => {
        const st = stepState(step, i);
        const next = i < RAIL.length - 1 ? stepState(step, i + 1) : 0;
        return (
          <View key={s} style={{ flex: 1, alignItems: "center", gap: 6 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                alignSelf: "stretch",
                height: 12,
              }}
            >
              <View
                style={{ flex: 1, height: 2, backgroundColor: i > 0 ? lineOf(st) : "transparent" }}
              />
              <Node st={st} />
              <View
                style={{
                  flex: 1,
                  height: 2,
                  backgroundColor: i < RAIL.length - 1 ? lineOf(next) : "transparent",
                }}
              />
            </View>
            <Text
              face="mono"
              size={10}
              weight={st === 1 ? 700 : 400}
              tone={st === 1 ? "text" : "faint"}
              numberOfLines={1}
            >
              {tr(`rail.${s}`)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** The row's small rail: five bars (drawing `.ms-steps`). */
export function MiniRail({ step }: { step: number }) {
  const t = useTheme();
  return (
    <View
      style={{ flexDirection: "row", gap: 3 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {RAIL.map((s, i) => (
        <View
          key={s}
          style={{
            width: 15,
            height: 3,
            borderRadius: t.radii.bar,
            backgroundColor: i <= step ? t.colors.muted : t.colors.lineHi,
          }}
        />
      ))}
    </View>
  );
}

/* ---------------------------------------------------------------- rows, buttons */

/** A key and its value on the slip (drawing `.ms-kv`). `ltr`: a number read left to right in Arabic
 * too (isolated, still at the end of the line; the website's `<bdi dir="ltr">`). */
export function Kv({
  k,
  v,
  mono,
  onPress,
  hint,
  ltr,
  testID,
}: {
  k: string;
  v: string;
  mono?: boolean;
  onPress?: () => void;
  hint?: string;
  ltr?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  const value = (
    <Text
      face={mono ? "mono" : "sans"}
      weight={700}
      size={13}
      tone={onPress ? "redText" : "text"}
      testID={testID}
    >
      {ltr ? `⁦${v}⁩` : v}
    </Text>
  );
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "baseline",
        gap: 10,
        paddingVertical: 6,
        borderTopWidth: 1,
        borderTopColor: t.colors.line2,
      }}
    >
      <Text size={13} tone="muted">
        {k}
      </Text>
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        {onPress ? (
          <Pressable
            accessibilityRole="link"
            accessibilityHint={hint}
            onPress={onPress}
            hitSlop={12}
          >
            {value}
          </Pressable>
        ) : (
          value
        )}
      </View>
    </View>
  );
}

/** The flow's dotted paper (drawing `.ms-flow`: a dot every 18 px at 5 % of the text colour). */
export function DotsBackground() {
  const t = useTheme();
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0 }}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="ms-dots" x="0" y="0" width="18" height="18" patternUnits="userSpaceOnUse">
            <Circle cx="1" cy="1" r="1" fill={t.colors.text} fillOpacity={0.06} />
          </Pattern>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#ms-dots)" />
      </Svg>
    </View>
  );
}

/** Signed out: Messages needs an account (the website's `RequireAuth`). */
export function SignedOut() {
  const tr = useTranslations("messages");
  const tErr = useTranslations("errors.codes");
  const tApp = useTranslations("app.profileTab");
  return (
    <Screen edges={["top", "bottom"]}>
      <View style={{ flexDirection: "row" }}>
        <BackButton round label={tr("back")} fallback="/(tabs)/profile" />
      </View>
      <EmptyState
        icon="chat"
        title={tr("title")}
        text={tErr("auth_required")}
        action={<Button label={tApp("signIn")} onPress={() => router.push("/sign-in" as Href)} />}
      />
    </Screen>
  );
}
