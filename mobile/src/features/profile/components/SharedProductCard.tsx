import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Icon, Text } from "@/components/ui";
import type { components, Tier } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { productHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

type Shared = components["schemas"]["SharedProductOut"];

const tokenKey = (token: string) =>
  token
    .replace(/^--/, "")
    .replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
const absolute = (url: string | null | undefined) =>
  !url
    ? null
    : /^https?:\/\//.test(url)
      ? url
      : `${apiOrigin()}${url.startsWith("/") ? "" : "/"}${url}`;

/**
 * A product shared in one of her posts (the website's `components/brand/SharedProduct.tsx`, on the
 * phone): the big card with its photo or the mini line, today's price, the store's evidence level,
 * "achat vérifié" when she bought it here; a product no longer for sale says so. A tap opens it.
 */
export function SharedProductCard({ shared }: { shared: Shared }) {
  const t = useTranslations("common.product");
  const tiers = useTranslations("tiers");
  const locale = useLocale();
  const theme = useTheme();
  const card = shared.card;
  if (!shared.available || !card) {
    return (
      <View
        testID="shared-product-gone"
        style={{
          marginTop: 10,
          padding: 12,
          borderRadius: theme.radii.strip,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: theme.colors.lineHi,
        }}
      >
        <Text size={13} tone="muted">
          {t("gone")}
        </Text>
      </View>
    );
  }
  const tier = card.store.tier as Tier;
  const price = formatDinars(card.promo_price ?? card.price, locale);
  const ship = card.delivery
    ? card.delivery.delivered
      ? card.delivery.delay_days != null
        ? t("ship", {
            fee: formatDinars(card.delivery.fee ?? "0", locale),
            days: card.delivery.delay_days,
          })
        : t("shipFee", { fee: formatDinars(card.delivery.fee ?? "0", locale) })
      : t("notHere")
    : "";
  const photo = absolute(card.photos[0]?.url);
  const big = shared.shape === "big";
  const open = () => router.push(productHref(card.id) as Href);

  return (
    <Pressable
      testID="shared-product"
      accessibilityRole="button"
      accessibilityLabel={t("open", { name: card.name })}
      onPress={open}
      style={({ pressed }) => ({
        marginTop: 10,
        overflow: "hidden",
        borderRadius: big ? theme.radii.xl : theme.radii.strip,
        borderWidth: 1,
        borderColor: pressed ? theme.colors.text : theme.colors.lineHi,
        backgroundColor: big ? theme.colors.panel : theme.colors.input,
      })}
    >
      {big ? (
        <View style={{ aspectRatio: 16 / 9, backgroundColor: theme.colors.panel2 }}>
          {photo ? (
            <Image
              source={{ uri: photo }}
              style={{ width: "100%", height: "100%", opacity: card.sold_out ? 0.5 : 1 }}
              contentFit="cover"
            />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Icon name="box" size={28} tone="faint" />
            </View>
          )}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: big ? 12 : 8 }}>
        {!big ? (
          <View
            style={{
              width: 58,
              height: 58,
              borderRadius: theme.radii.md,
              overflow: "hidden",
              backgroundColor: theme.colors.panel2,
            }}
          >
            {photo ? (
              <Image
                source={{ uri: photo }}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
              />
            ) : (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <Icon name="box" size={20} tone="faint" />
              </View>
            )}
          </View>
        ) : null}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text weight={700} size={big ? 16 : 14.5} numberOfLines={1}>
            {card.name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text size={12.5} weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>
              {card.store.name}
            </Text>
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: theme.colors[tokenKey(tierLook(tier).color)],
              }}
            />
            <Text size={12.5} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {tiers(`${tier}.label` as "resolved.label")}
            </Text>
          </View>
          {ship ? (
            <Text face="mono" size={11} tone="faint" numberOfLines={1}>
              {ship}
            </Text>
          ) : null}
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <Text face="display" weight={700} size={big ? 18 : 16}>
            {price}{" "}
            <Text size={11} weight={600} tone="muted">
              {t("dt")}
            </Text>
          </Text>
          {shared.verified_purchase ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              <Icon name="check" size={11} tone="green" strokeWidth={3} />
              <Text size={11.5} weight={700} tone="green">
                {t("verified")}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {big ? (
        <Text size={12} tone="faint" style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
          {t("today")}
        </Text>
      ) : null}
    </Pressable>
  );
}
