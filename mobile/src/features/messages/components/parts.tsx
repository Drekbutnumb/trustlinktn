/**
 * Small pieces of the Messages screens (the drawing's marks, made of tokens): the dashed ticket line
 * and its perforation, the tinted thumb and the other side's badge, the verified tag, the price tag,
 * the order's rail, a key / value row, the dotted background of the flow, the back button.
 */
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Pattern, Rect } from "react-native-svg";

import { Button, EmptyState, Icon, Screen, Text, type IconName } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { absoluteUrl } from "../api";
import { tintTokens } from "../logic";
import { RAIL } from "../web/data";
import { initials, stepState } from "../web/rules";

/* ---------------------------------------------------------------- lines */

/** A dashed line (the ticket's tear line): a dashed box clipped to its top edge, so it works everywhere. */
export function DashedLine({ tone = "lineHi", width = 1.5 }: { tone?: keyof ThemeColors; width?: number }) {
  const t = useTheme();
  return (
    <View style={{ height: width, overflow: "hidden" }} pointerEvents="none">
      <View
        style={{
          height: width * 3,
          borderWidth: width,
          borderStyle: "dashed",
          borderColor: t.colors[tone],
          borderRadius: 1,
        }}
      />
    </View>
  );
}

/** The slip's perforation: a dashed line with a notch on each side (drawing `.ms-perf`). */
export function Perf({ inset = 14, notch = "paper" }: { inset?: number; notch?: keyof ThemeColors }) {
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

/** The conversation's thumb: the product photo, or the tinted placeholder with a box (order) or a tag. */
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
  const uri = absoluteUrl(url);
  return (
    <TintTile seed={seed} size={size}>
      {uri ? (
        <Image
          source={{ uri }}
          style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0 }}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Icon name={order ? "box" : "tag"} size={size * 0.46} strokeWidth={1.5} color={t.colors.onPhoto} />
      )}
    </TintTile>
  );
}

/** The other side's round badge on the thumb: a store in its tint, a buyer on the avatar colour. */
export function PartyBadge({ name, store, seed, size = 22 }: { name: string; store: boolean; seed: string; size?: number }) {
  const t = useTheme();
  const tint = tintTokens(seed);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: t.colors.bg,
        backgroundColor: store ? t.colors[tint.base] : t.colors.panel2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text face="display" weight={700} size={size * 0.4} tone="avatarText" lineHeight={size * 0.5}>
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

/** The price on a label with a hole (the website's `PriceTag`, small). */
export function PriceTag({ amount, unit }: { amount: string; unit: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingStart: 8,
        paddingEnd: 9,
        paddingVertical: 3,
        borderRadius: t.radii.xs,
        backgroundColor: t.colors.text,
      }}
    >
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: t.colors.bg }} />
      <Text face="mono" weight={700} size={13} tone="bg">
        {amount}{" "}
        <Text face="mono" weight={700} size={10.5} tone="bg">
          {unit}
        </Text>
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
      accessibilityLabel={step >= 0 ? tr("railAria", { step: tr(`rail.${RAIL[step]}`) }) : undefined}
    >
      {RAIL.map((s, i) => {
        const st = stepState(step, i);
        const next = i < RAIL.length - 1 ? stepState(step, i + 1) : 0;
        return (
          <View key={s} style={{ flex: 1, alignItems: "center", gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", alignSelf: "stretch", height: 12 }}>
              <View style={{ flex: 1, height: 2, backgroundColor: i > 0 ? lineOf(st) : "transparent" }} />
              <Node st={st} />
              <View
                style={{ flex: 1, height: 2, backgroundColor: i < RAIL.length - 1 ? lineOf(next) : "transparent" }}
              />
            </View>
            <Text face="mono" size={10} weight={st === 1 ? 700 : 400} tone={st === 1 ? "text" : "faint"} numberOfLines={1}>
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
    <View style={{ flexDirection: "row", gap: 3 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {RAIL.map((s, i) => (
        <View
          key={s}
          style={{
            width: 15,
            height: 3,
            borderRadius: t.radii.bar,
            backgroundColor: i <= step ? t.colors.stepBlue : t.colors.lineHi,
          }}
        />
      ))}
    </View>
  );
}

/* ---------------------------------------------------------------- rows, buttons */

/** A key and its value on the slip (drawing `.ms-kv`). */
export function Kv({ k, v, mono, onPress, hint }: { k: string; v: string; mono?: boolean; onPress?: () => void; hint?: string }) {
  const t = useTheme();
  const value = (
    <Text face={mono ? "mono" : "sans"} weight={700} size={13} tone={onPress ? "redText" : "text"}>
      {v}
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
          <Pressable accessibilityRole="link" accessibilityHint={hint} onPress={onPress} hitSlop={10}>
            {value}
          </Pressable>
        ) : (
          value
        )}
      </View>
    </View>
  );
}

/** A round icon button with a 44 px target (back, the context, closing). */
export function IconButton({
  icon,
  label,
  onPress,
  flip,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Mirror the icon in Arabic (an arrow). */
  flip?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: t.colors.line,
        backgroundColor: pressed ? t.colors.panel2 : "transparent",
        alignItems: "center",
        justifyContent: "center",
      })}
    >
      <View style={flip && rtl ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Icon name={icon} size={16} />
      </View>
    </Pressable>
  );
}

/** Back to where the reader came from (the Profil menu, a notification), else to Profil. */
export function goBack(fallback: Href = "/(tabs)/profile" as Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/** The flow's dotted paper (drawing `.ms-flow`: a dot every 18 px at 5 % of the text colour). */
export function DotsBackground() {
  const t = useTheme();
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0 }}>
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
        <IconButton icon="arrowLeft" flip label={tr("back")} onPress={() => goBack()} />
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
