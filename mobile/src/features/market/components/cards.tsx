/**
 * The Marché's cards on the phone (the website's MarketCard.tsx): the feed card (the photo montage,
 * the store on glass, the name and price on the photo, the facts under it), the grid card (the same
 * size for every product), and a tile of "Arrivés récemment".
 */
import { useState } from "react";
import { Pressable, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Icon, IconButton, Text } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars, totalOf } from "@/lib/money";
import { useTheme } from "@/theme";

import { saveProduct, type Card } from "../api";
import { initials } from "../logic";
import { isDrop, montage } from "../web/rules";
import type { Labels } from "../web/components/labels";
import { ColourDot, Glass, Shade, SizeBox, usePriceTag } from "./parts";

export interface CardProps {
  card: Card;
  labels: Labels;
  signedIn: boolean;
  /** Opens the product (or its thread). */
  onOpen: (id: string, focus?: "thread") => void;
  ago: (at: string) => string;
}

/** "Enregistrer" on a card's photo: kept at once, undone when the call fails. */
function SaveOnPhoto({ id, saved }: { id: string; saved: boolean }) {
  const t = useTranslations("market");
  const [on, setOn] = useState(saved);
  return (
    <Glass round={false} style={{ position: "absolute", top: 10, end: 10, gap: 0 }}>
      <IconButton
        icon="bookmark"
        iconSize={20}
        label={on ? t("saved") : t("save")}
        on={on}
        fill={on}
        tone={on ? "red" : "onPhoto"}
        onPress={async () => {
          setOn(!on);
          await saveProduct(id, !on).catch(() => setOn(on));
        }}
      />
    </Glass>
  );
}

const FEED_HEIGHT = 320;

/** A card of the feed. */
export function FeedCard({ card, labels, signedIn, onOpen, ago }: CardProps) {
  const t = useTranslations("market");
  const price = usePriceTag();
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const m = montage(card.photos, card.photos.length);
  const photos = [m.big, ...m.small].filter((p): p is NonNullable<typeof p> => p !== null);
  const shown = photos.length ? photos : [null];
  const total = card.delivery?.delivered
    ? totalOf(card.promo_price ?? card.price, card.delivery.fee)
    : null;

  const tile = (p: (typeof shown)[number], i: number, last: boolean) => (
    <Pressable
      key={p?.id ?? "none"}
      testID={i === 0 ? "market-card-open" : undefined}
      accessibilityRole="button"
      accessibilityLabel={
        i === 0 ? t("open", { name: card.name }) : t("photoN", { n: i + 1, name: card.name })
      }
      onPress={() => onOpen(card.id)}
      style={{ flex: 1 }}
    >
      <ProductPhoto
        url={p?.url ?? null}
        seed={card.id + i}
        dim={card.sold_out}
        category={card.category_code}
        style={{ flex: 1 }}
      />
      {last && m.more > 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            start: 0,
            end: 0,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.mask,
            opacity: 0.6,
          }}
        >
          <Text face="display" weight={700} size={22} tone="onPhoto">
            +{m.more}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );

  return (
    <View
      testID="market-card"
      accessibilityLabel={card.name}
      style={{
        overflow: "hidden",
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderRadius: theme.radii.lg,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View
        style={{
          height: FEED_HEIGHT,
          flexDirection: "row",
          gap: 2,
          backgroundColor: theme.colors.line2,
        }}
      >
        <View style={{ flex: shown.length > 1 ? 2 : 1 }}>
          {tile(shown[0], 0, shown.length === 1)}
        </View>
        {shown.length > 1 ? (
          <View style={{ flex: 1, gap: 2 }}>
            {shown.slice(1).map((p, i) => tile(p, i + 1, i + 1 === shown.length - 1))}
          </View>
        ) : null}
        <Shade height={150} />
        <Glass
          style={{
            position: "absolute",
            top: 12,
            start: 12,
            maxWidth: "62%",
            padding: 4,
            paddingEnd: 10,
          }}
        >
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 12,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: theme.colors.hi,
            }}
          >
            <Text size={10} weight={700} tone="onPhoto">
              {initials(card.store.name)}
            </Text>
          </View>
          <Text size={12.5} weight={700} tone="onPhoto" numberOfLines={1} style={{ flexShrink: 1 }}>
            {card.store.name}
          </Text>
        </Glass>
        {signedIn ? <SaveOnPhoto id={card.id} saved={card.viewer.saved} /> : null}
        <View
          pointerEvents="none"
          style={{ position: "absolute", start: 14, end: 110, bottom: 14 }}
        >
          <Text face="mono" size={11.5} tone="onPhoto" style={{ opacity: 0.85 }} numberOfLines={1}>
            {card.published_at ? ago(card.published_at) : ""} ·{" "}
            {labels.category(card.category_code)}
          </Text>
          <Text
            face="display"
            weight={700}
            size={20}
            tone="onPhoto"
            numberOfLines={2}
            style={{ marginTop: 3 }}
          >
            {card.name}
          </Text>
        </View>
        <PriceTag
          {...price(card.price, card.promo_price)}
          style={{ position: "absolute", end: 14, bottom: 14 }}
        />
      </View>

      <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 10 }}>
        {card.sold_out ? (
          <Text size={13} weight={700} tone="muted">
            {t("soldOut")}
          </Text>
        ) : null}
        {isDrop(card.price_drop) ? (
          <View
            style={{
              alignSelf: "flex-start",
              borderWidth: 1,
              borderColor: theme.colors.okLine,
              borderRadius: theme.radii.xs,
              paddingHorizontal: 8,
              paddingVertical: 2,
            }}
          >
            <Text face="mono" size={12} tone="green">
              ↓{" "}
              {t("drop", {
                from: formatDinars(card.price_drop.from, locale),
                to: formatDinars(card.price_drop.to, locale),
                date: format.dateTime(new Date(card.price_drop.at), {
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            </Text>
          </View>
        ) : null}
        {card.colours.length + card.sizes.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            {card.colours.map((c) => (
              <View key={c.code} accessible accessibilityLabel={labels.value("colour", c.code)}>
                <ColourDot hex={c.hex} />
              </View>
            ))}
            {card.sizes.map((s) => (
              <SizeBox
                key={`${s.axis}-${s.code}`}
                label={labels.value(s.axis, s.code)}
                out={!s.in_stock}
              />
            ))}
          </View>
        ) : null}
        {total !== null && card.delivery ? (
          <Text face="mono" size={12.5} tone="textSoft" testID="card-total">
            {t("total", {
              price: formatDinars(card.promo_price ?? card.price, locale),
              fee: formatDinars(card.delivery.fee, locale),
              total: formatDinars(total, locale),
            })}
          </Text>
        ) : card.delivery && !card.delivery.delivered ? (
          <Text size={12.5} tone="muted">
            {t("notDelivered")}
          </Text>
        ) : null}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderTopWidth: 1,
            borderTopColor: theme.colors.line2,
            paddingTop: 10,
          }}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpen(card.id, "thread")}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 44,
              paddingHorizontal: 12,
              borderWidth: 1,
              borderColor: theme.colors.line,
              borderRadius: theme.radii.md,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Icon name="message" size={14} />
            <Text size={13} weight={700}>
              {t("ask")}
            </Text>
          </Pressable>
          <View style={{ flex: 1 }} />
          <Text face="mono" size={12} tone="muted">
            {t("comments", { n: card.comments })}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** A card of the grid: a square photo, the price on it, the name, the store and the category. */
export function GridCard({ card, labels, onOpen }: CardProps) {
  const theme = useTheme();
  const price = usePriceTag();
  return (
    <Pressable
      testID="market-card"
      accessibilityRole="button"
      accessibilityLabel={card.name}
      onPress={() => onOpen(card.id)}
      style={({ pressed }) => ({
        flex: 1,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
        borderRadius: theme.radii.lg,
        backgroundColor: theme.colors.panel,
      })}
    >
      <View style={{ aspectRatio: 1 }}>
        <ProductPhoto
          url={card.photos[0]?.thumb_url ?? card.photos[0]?.url}
          seed={card.id + 0}
          category={card.category_code}
          dim={card.sold_out}
          style={{ flex: 1 }}
        />
        <PriceTag
          {...price(card.price, card.promo_price)}
          size="sm"
          style={{ position: "absolute", end: 8, bottom: 8 }}
        />
      </View>
      <View style={{ paddingHorizontal: 10, paddingVertical: 9, gap: 3 }}>
        <Text weight={700} size={14} numberOfLines={2} lineHeight={18}>
          {card.name}
        </Text>
        <Text size={12} tone="muted" numberOfLines={1}>
          {card.store.name} · {labels.category(card.category_code)}
        </Text>
      </View>
    </Pressable>
  );
}

/** A tile of "Arrivés récemment": the photo with its price and age, the store, the name. */
export function RecentTile({ card, onOpen, ago }: Pick<CardProps, "card" | "onOpen" | "ago">) {
  const theme = useTheme();
  const price = usePriceTag();
  const locale = useLocale();
  const t = useTranslations("market");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.name}
      onPress={() => onOpen(card.id)}
      style={({ pressed }) => ({
        width: 150,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
        borderRadius: theme.radii.md,
        backgroundColor: theme.colors.panel,
      })}
    >
      <View style={{ height: 104 }}>
        <ProductPhoto
          url={card.photos[0]?.thumb_url ?? card.photos[0]?.url}
          seed={card.id + 0}
          category={card.category_code}
          style={{ flex: 1 }}
        />
        <PriceTag
          {...price(card.price, card.promo_price)}
          size="sm"
          style={{ position: "absolute", end: 6, bottom: 6 }}
        />
        {card.published_at ? (
          <Glass
            style={{
              position: "absolute",
              top: 6,
              start: 6,
              paddingHorizontal: 6,
              paddingVertical: 1,
            }}
          >
            <Text face="mono" size={10.5} tone="onPhoto">
              {ago(card.published_at)}
            </Text>
          </Glass>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
        <Text size={12} weight={700} numberOfLines={1}>
          {card.store.name}
        </Text>
        <Text size={12} tone="muted" numberOfLines={1}>
          {card.name} · {formatDinars(card.promo_price ?? card.price, locale)} {t("dt")}
        </Text>
      </View>
    </Pressable>
  );
}
