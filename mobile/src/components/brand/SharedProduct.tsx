import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";

import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Text } from "@/components/ui/Text";
import type { components, Tier } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { productHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import { PriceTag } from "./PriceTag";
import { ProductPhoto } from "./ProductPhoto";

type Shared = components["schemas"]["SharedProductOut"];

/** "--tier-one" -> "tierOne" (the synced token names). */
const tokenKey = (token: string) =>
  token
    .replace(/^--/, "")
    .replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;

const open = (id: string, focus?: "thread") =>
  router.push((focus ? `${productHref(id)}?focus=${focus}` : productHref(id)) as Href);

/** A dark band on a photo (the store's name, "achat vérifié", "+3 photos"). */
function OnPhoto({ children, style }: { children: ReactNode; style: ViewStyle }) {
  const t = useTheme();
  return (
    <View style={[{ position: "absolute", borderRadius: t.radii.pill, overflow: "hidden" }, style]}>
      <View
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          start: 0,
          end: 0,
          backgroundColor: t.colors.bg,
          opacity: 0.6,
        }}
      />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          paddingHorizontal: 9,
          height: 26,
        }}
      >
        {children}
      </View>
    </View>
  );
}

/**
 * A product shared in a community post (the website's components/brand/SharedProduct.tsx, drawing
 * home-desktop "pc-big" and "pc-mini"): a big card with its photo, or a mini line. Today's price
 * and stock; "achat vérifié" when the writer bought it here; a product no longer for sale says so.
 */
export function SharedProduct({ shared, style }: { shared: Shared; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const tr = useTranslations("common.product");
  const tiers = useTranslations("tiers");
  const locale = useLocale();
  const card = shared.card;
  if (!shared.available || !card) {
    return (
      <View
        testID="shared-product-gone"
        style={[
          {
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderRadius: t.radii.strip,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: t.colors.lineHi,
          },
          style,
        ]}
      >
        <Text size={13} tone="muted">
          {tr("gone")}
        </Text>
      </View>
    );
  }

  const tier = card.store.tier as Tier;
  const level = tiers(`${tier}.label` as "resolved.label");
  const dot = (
    <View
      style={{
        width: 7,
        height: 7,
        borderRadius: 4,
        backgroundColor: t.colors[tokenKey(tierLook(tier).color)],
      }}
    />
  );
  const price = formatDinars(card.promo_price ?? card.price, locale);
  const ship = card.delivery
    ? card.delivery.delivered
      ? card.delivery.delay_days != null
        ? tr("ship", {
            fee: formatDinars(card.delivery.fee ?? "0", locale),
            days: card.delivery.delay_days,
          })
        : tr("shipFee", { fee: formatDinars(card.delivery.fee ?? "0", locale) })
      : tr("notHere")
    : "";
  const first = card.photos[0];

  if (shared.shape === "mini") {
    return (
      <Pressable
        testID="shared-product"
        accessibilityRole="button"
        accessibilityLabel={tr("open", { name: card.name })}
        onPress={() => open(card.id)}
        style={({ pressed }) => [
          {
            flexDirection: "row",
            alignItems: "center",
            borderRadius: t.radii.strip,
            borderWidth: 1,
            borderColor: pressed ? t.colors.text : t.colors.lineHi,
            backgroundColor: t.colors.input,
            overflow: "hidden",
          },
          style,
        ]}
      >
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, padding: 8 }}>
          <ProductPhoto
            url={first?.thumb_url ?? first?.url}
            seed={card.id}
            category={card.category_code}
            size={58}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text weight={700} size={14.5} numberOfLines={1}>
              {card.name}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text weight={700} size={12.5} numberOfLines={1} style={{ flexShrink: 1 }}>
                {card.store.name}
              </Text>
              {dot}
              <Text size={12.5} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                {level}
              </Text>
            </View>
            {ship ? (
              <Text face="mono" size={11} tone="faint" numberOfLines={1}>
                {ship}
              </Text>
            ) : null}
          </View>
        </View>
        <View
          style={{
            alignSelf: "stretch",
            justifyContent: "center",
            alignItems: "flex-end",
            gap: 6,
            paddingHorizontal: 12,
            borderStartWidth: 1.5,
            borderStyle: "dashed",
            borderStartColor: t.colors.lineHi,
          }}
        >
          <PriceTag amount={price} unit={tr("dt")} size="sm" />
          {shared.verified_purchase ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              <Icon name="check" size={11} tone="green" strokeWidth={3} />
              <Text size={11.5} weight={700} tone="green">
                {tr("verified")}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  }

  const more = Math.max(0, card.photos.length - 1);
  return (
    <View
      testID="shared-product"
      style={[
        {
          borderRadius: t.radii.xl,
          borderWidth: 1,
          borderColor: t.colors.lineHi,
          backgroundColor: t.colors.panel,
          overflow: "hidden",
        },
        style,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr("open", { name: card.name })}
        onPress={() => open(card.id)}
        style={{ aspectRatio: 16 / 9 }}
      >
        <ProductPhoto
          url={first?.url ?? first?.thumb_url}
          seed={card.id}
          category={card.category_code}
          dim={card.sold_out}
          style={{ flex: 1 }}
        />
        <OnPhoto style={{ top: 10, start: 10 }}>
          <Text face="mono" size={9} weight={700} tone="onPhoto">
            {card.store.name.slice(0, 2).toUpperCase()}
          </Text>
          <Text size={12} weight={700} tone="onPhoto" numberOfLines={1}>
            {card.store.name}
          </Text>
        </OnPhoto>
        {shared.verified_purchase ? (
          <OnPhoto style={{ top: 10, end: 10 }}>
            <Icon name="check" size={11} tone="onPhoto" strokeWidth={3.2} />
            <Text caps size={10.5} weight={700} tone="onPhoto">
              {tr("verified")}
            </Text>
          </OnPhoto>
        ) : null}
        <View
          style={{
            position: "absolute",
            start: 10,
            bottom: 10,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <PriceTag amount={price} unit={tr("dt")} />
          {card.promo_price ? (
            <Text
              face="mono"
              size={12}
              tone="onPhoto"
              style={{ textDecorationLine: "line-through" }}
            >
              {formatDinars(card.price, locale)}
            </Text>
          ) : null}
        </View>
        {more > 0 ? (
          <OnPhoto style={{ bottom: 10, end: 10 }}>
            <Text face="mono" size={10.5} weight={700} tone="onPhoto">
              {tr("morePhotos", { n: more })}
            </Text>
          </OnPhoto>
        ) : null}
      </Pressable>
      <View style={{ padding: 12, gap: 6 }}>
        <Text weight={700} size={16} numberOfLines={1}>
          {card.name}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {dot}
          <Text size={12.5} tone="muted" numberOfLines={1}>
            {level}
          </Text>
        </View>
        {card.sizes.length || card.colours.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            {card.colours.slice(0, 6).map((c) => (
              <View
                key={c.code}
                accessibilityLabel={c.code}
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  borderWidth: 1,
                  borderColor: t.colors.lineHi,
                  // the product's own colour (a fact of the product, not a theme colour)
                  backgroundColor: c.hex ?? t.colors.panel2,
                }}
              />
            ))}
            {card.sizes.slice(0, 8).map((s) => (
              <View
                key={`${s.axis}-${s.code}`}
                style={{
                  height: 24,
                  paddingHorizontal: 8,
                  borderRadius: t.radii.md,
                  borderWidth: 1,
                  borderColor: t.colors.line,
                  justifyContent: "center",
                }}
              >
                <Text
                  face="mono"
                  size={11}
                  tone={s.in_stock ? "text" : "faint"}
                  style={{
                    textTransform: "uppercase",
                    textDecorationLine: s.in_stock ? "none" : "line-through",
                  }}
                >
                  {s.code}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {ship ? (
          <Text face="mono" size={12} tone="muted">
            {ship}
          </Text>
        ) : null}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            marginTop: 4,
          }}
        >
          <Button
            size="md"
            label={card.sold_out ? tr("see") : tr("order")}
            onPress={() => open(card.id)}
          />
          <Button
            size="md"
            variant="outline"
            label={tr("ask")}
            onPress={() => open(card.id, "thread")}
          />
        </View>
        <Text size={12} tone="faint">
          {tr("today")}
        </Text>
      </View>
    </View>
  );
}
