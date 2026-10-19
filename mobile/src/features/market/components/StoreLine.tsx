import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { hitSlopFor, Icon, Text, type TextProps } from "@/components/ui";
import { asTier, isTier } from "@/lib/api";
import { directionOf, useTranslations } from "@/lib/i18n";
import { storeHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import { initials } from "../logic";

export interface StoreRef {
  name: string;
  slug?: string | null;
  tier?: string | null;
  verification_kind?: "social" | "native" | null;
}

const tokenKey = (token: string) =>
  token
    .replace(/^--/, "")
    .replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;

export function LevelDot({ tier, size = 7 }: { tier?: string | null; size?: number }) {
  const t = useTheme();
  const tiers = useTranslations("tiers");
  if (!tier || !isTier(tier)) return null;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={tiers(`${tier}.label` as "none.label")}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        flexShrink: 0,
        backgroundColor: t.colors[tokenKey(tierLook(asTier(tier)).color)],
      }}
    />
  );
}

export function useLevelName(): (tier?: string | null) => string {
  const tiers = useTranslations("tiers");
  return (tier) => (tier && isTier(tier) ? tiers(`${tier}.label` as "none.label") : "");
}

export function VerifiedTick({
  kind,
  size = 13,
  tone = "text",
}: {
  kind?: "social" | "native" | null;
  size?: number;
  tone?: keyof ThemeColors;
}) {
  const t = useTranslations("market.window");
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={kind === "native" ? t("verifiedHere") : t("verified")}
    >
      <Icon name="verify" size={size} tone={tone} />
    </View>
  );
}

export function StoreName({
  store,
  onNavigate,
  size = 13,
  weight = 700,
  tone = "text",
  testID = "store-link",
}: {
  store: StoreRef;
  onNavigate?: () => void;
  size?: number;
  weight?: TextProps["weight"];
  tone?: keyof ThemeColors;
  testID?: string;
}) {
  const t = useTranslations("market.store");
  const theme = useTheme();
  const direction = directionOf(store.name);
  const words = (
    <Text
      size={size}
      weight={weight}
      tone={tone}
      numberOfLines={1}
      style={[
        store.slug
          ? { textDecorationLine: "underline", textDecorationColor: theme.colors.lineHi }
          : null,
        direction ? { writingDirection: direction } : null,
      ]}
    >
      {store.name}
    </Text>
  );
  if (!store.slug) return <View style={{ flexShrink: 1 }}>{words}</View>;
  const slug = store.slug;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`${store.name} · ${t("page")}`}
      hitSlop={{ ...hitSlopFor(Math.round(size * 1.45)), left: 4, right: 4 }}
      onPress={() => {
        onNavigate?.();
        router.push(storeHref(slug) as Href);
      }}
      style={{ flexShrink: 1 }}
    >
      {words}
    </Pressable>
  );
}

export function StoreMark({
  name,
  size = 28,
  square = false,
}: {
  name: string;
  size?: number;
  square?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: square ? t.radii.sm : size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.colors.panel2,
        flexShrink: 0,
      }}
    >
      <Text face="display" size={Math.max(8.5, Math.round(size * 0.36))} weight={700}>
        {initials(name)}
      </Text>
    </View>
  );
}
