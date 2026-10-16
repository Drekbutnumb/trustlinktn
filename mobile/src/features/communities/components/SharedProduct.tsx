import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import type { Tier } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { productHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import type { SharedProductShape } from "../api";
import { DashedNote, pictureUri } from "./parts";

/** "--tier-one" -> "tierOne" (the synced token names). */
const tokenKey = (token: string) =>
  token
    .replace(/^--/, "")
    .replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;

const open = (id: string, focus?: "thread") =>
  router.push((focus ? `${productHref(id)}?focus=${focus}` : productHref(id)) as Href);

/** The website's price tag (`PriceTag`): the amount on a dark label with its hole. */
function PriceTag({
  amount,
  unit,
  small = false,
}: {
  amount: string;
  unit: string;
  small?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        alignSelf: "flex-start",
        paddingStart: small ? 8 : 10,
        paddingEnd: small ? 9 : 12,
        paddingVertical: small ? 3 : 5,
        borderRadius: t.radii.xs,
        backgroundColor: t.colors.text,
      }}
    >
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: t.colors.bg }} />
      <Text face="mono" weight={700} size={small ? 13 : 17} tone="bg">
        {amount}
      </Text>
      <Text face="mono" weight={700} size={10.5} tone="bg">
        {unit}
      </Text>
    </View>
  );
}

/** A dark band on a photo (the store's name, "achat vérifié", "+3 photos"). */
function OnPhoto({ children, style }: { children: ReactNode; style: object }) {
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
 * A product shared in a community post (website `SharedProduct`, drawing home-desktop "pc-big" and
 * "pc-mini"): a big card with its photo, or a mini line; today's price and stock; "achat vérifié"
 * when the writer bought it here; a product no longer for sale says so.
 */
export function SharedProduct({ shared }: { shared: SharedProductShape }) {
  const t = useTheme();
  const tr = useTranslations("common.product");
  const tiers = useTranslations("tiers");
  const locale = useLocale();
  const card = shared.card;
  if (!shared.available || !card) return <DashedNote>{tr("gone")}</DashedNote>;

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
  const photo = pictureUri(card.photos[0]?.thumb_url ?? card.photos[0]?.url);
  const photoBox = (
    <View
      style={{
        flex: 1,
        backgroundColor: t.colors.panel2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {photo ? (
        <Image
          source={{ uri: photo }}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            start: 0,
            end: 0,
            opacity: card.sold_out ? 0.5 : 1,
          }}
          contentFit="cover"
        />
      ) : (
        <Icon name="image" size={22} tone="faint" />
      )}
    </View>
  );

  if (shared.shape === "mini") {
    return (
      <Pressable
        testID="shared-product"
        accessibilityRole="button"
        accessibilityLabel={tr("open", { name: card.name })}
        onPress={() => open(card.id)}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          borderRadius: t.radii.strip,
          borderWidth: 1,
          borderColor: pressed ? t.colors.text : t.colors.lineHi,
          backgroundColor: t.colors.input,
          overflow: "hidden",
        })}
      >
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, padding: 8 }}>
          <View style={{ width: 58, height: 58, borderRadius: t.radii.md, overflow: "hidden" }}>
            {photoBox}
          </View>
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
          <PriceTag amount={price} unit={tr("dt")} small />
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
      style={{
        borderRadius: t.radii.xl,
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        backgroundColor: t.colors.panel,
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr("open", { name: card.name })}
        onPress={() => open(card.id)}
        style={{ aspectRatio: 16 / 9 }}
      >
        {photoBox}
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
