/**
 * The store behind a product, wherever it is named (a card, the product, the basket, the search):
 * its name as a link to its page, the verified tick, its level as a dot in the tier's colour (the
 * evidence state, never a verdict). The website's StoreLine.tsx.
 */
import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { hitSlopFor, Icon, Text, type TextProps } from "@/components/ui";
import { asTier, isTier } from "@/lib/api";
import { directionOf, useTranslations } from "@/lib/i18n";
import { storeHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import { initials } from "../logic";

/** What every place that names a store knows of it. */
export interface StoreRef {
  name: string;
  slug?: string | null;
  tier?: string | null;
  verification_kind?: "social" | "native" | null;
}

/** "--tier-one" -> "tierOne" (the synced token names). */
const tokenKey = (token: string) =>
  token
    .replace(/^--/, "")
    .replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;

/** The store's level as a dot in its tier colour. */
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

/** The level's short name ("Aucun signalement"), for a line of facts. */
export function useLevelName(): (tier?: string | null) => string {
  const tiers = useTranslations("tiers");
  return (tier) => (tier && isTier(tier) ? tiers(`${tier}.label` as "none.label") : "");
}

/** "Propriétaire vérifié" or "Vérifiée sur TrustLinkTN": only verified stores sell here. */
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

/** The store's name: a link to its page when it has one (`/stores/<slug>`), else plain words. */
export function StoreName({
  store,
  onNavigate,
  size = 13,
  weight = 700,
  tone = "text",
  testID = "store-link",
}: {
  store: StoreRef;
  /** Called before leaving (a sheet closes itself). */
  onNavigate?: () => void;
  size?: number;
  weight?: TextProps["weight"];
  tone?: keyof ThemeColors;
  testID?: string;
}) {
  const t = useTranslations("market.store");
  const theme = useTheme();
  // the name in its own direction: "Chic Sto…" in an Arabic card, never "…ic Store"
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
      // a line of text (12.5 px: 18 px high) gets the 44 px a finger needs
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

/** The store's round (or square) mark with its initials. */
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
