/**
 * The product's photos on black (the website's stage): "La boutique · n" (the store's photos in their
 * real shape: swipe between them, tap a thumbnail to jump) or "Les acheteurs · n" (what was announced
 * next to what a buyer received: her review photos a moderator checked, with @nickname · day ·
 * comme annoncé / pas comme annoncé). Under the photo, its fact (a registered original, seen earlier
 * elsewhere: facts, never a verdict).
 */
import { useRef } from "react";
import { FlatList, Pressable, ScrollView, View, useWindowDimensions } from "react-native";

import { ProductPhoto } from "@/components/brand";
import { Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { BuyerPhoto, Product } from "../api";
import { GALLERIES, type GalleryKind } from "../data";
import { photoFactOf } from "../logic";
import { Glass } from "./parts";

type Photo = Product["photos"][number];

/** A word on a photo ("annoncé", "reçu", the buyer's line). */
function OnPhoto({ children, style }: { children: string; style?: object }) {
  return (
    <Glass style={{ position: "absolute", paddingHorizontal: 8, paddingVertical: 3, ...style }}>
      <Text size={11.5} weight={700} tone="onPhoto" style={{ flexShrink: 1 }}>
        {children}
      </Text>
    </Glass>
  );
}

export function Gallery({
  product,
  index,
  onIndex,
  kind,
  onKind,
}: {
  product: Product;
  index: number;
  onIndex: (i: number) => void;
  kind: GalleryKind;
  onKind: (k: GalleryKind) => void;
}) {
  const t = useTranslations("market.window");
  const format = useFormatter();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<Photo | BuyerPhoto | null>>(null);
  const shop: (Photo | null)[] = product.photos.length ? product.photos : [null];
  const buyers = product.buyer_photos ?? [];
  const height = Math.round(width * 1.05);
  const total = kind === "shop" ? Math.max(1, product.photos.length) : buyers.length;
  const data: (Photo | BuyerPhoto | null)[] = kind === "shop" ? shop : buyers;

  const go = (i: number) => {
    onIndex(i);
    list.current?.scrollToOffset({ offset: i * width, animated: !theme.reducedMotion });
  };

  const caption = (b: BuyerPhoto) =>
    [
      b.author ? `@${b.author.replace(/^@/, "")}` : null,
      b.received_on
        ? format.dateTime(new Date(`${b.received_on}T12:00:00`), {
            day: "2-digit",
            month: "2-digit",
          })
        : null,
      b.as_described === false
        ? t("gallery.notAsDescribed")
        : b.as_described
          ? t("gallery.asDescribed")
          : null,
    ]
      .filter(Boolean)
      .join(" · ");

  const half = Math.floor((width - 16 * 2 - 8) / 2);
  const fact =
    kind === "buyers"
      ? buyers.length
        ? t("gallery.factBuyer")
        : ""
      : ((f) =>
          !f
            ? ""
            : f.kind === "shop"
              ? t("gallery.factShop")
              : f.kind === "originalOf"
                ? t("gallery.factOriginalOf", { store: f.store })
                : t("gallery.factSeenEarlier", { store: f.store }))(
          photoFactOf(product.photos[index]?.facts, product.originals ?? false),
        );

  return (
    <View style={{ gap: 8 }}>
      <View style={{ width, height, backgroundColor: theme.colors.mask }}>
        {kind === "buyers" && buyers.length === 0 ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
            <Text size={13} tone="onPhoto" align="center" style={{ opacity: 0.75 }}>
              {t("gallery.noBuyer")}
            </Text>
          </View>
        ) : (
          <FlatList
            key={kind}
            ref={list}
            data={data}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(p, i) => (p && "id" in p ? p.id : `${kind}-${i}`)}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            scrollEventThrottle={32}
            onScroll={(e) => {
              const i = Math.round(e.nativeEvent.contentOffset.x / width);
              if (i !== index && i >= 0 && i < data.length) onIndex(i);
            }}
            renderItem={({ item, index: i }) =>
              kind === "shop" ? (
                <ProductPhoto
                  url={(item as Photo | null)?.url}
                  seed={product.id + i}
                  category={product.category_code}
                  fit="contain"
                  dim={product.sold_out}
                  style={{ width, height }}
                />
              ) : (
                <View
                  testID="buyer-photos"
                  style={{
                    width,
                    height,
                    flexDirection: "row",
                    gap: 8,
                    paddingHorizontal: 16,
                    paddingTop: 56,
                    paddingBottom: 44,
                  }}
                >
                  <View style={{ width: half, overflow: "hidden", borderRadius: theme.radii.md }}>
                    <ProductPhoto
                      url={product.photos[0]?.url}
                      seed={product.id + 0}
                      category={product.category_code}
                      fit="contain"
                      style={{ flex: 1 }}
                    />
                    <OnPhoto style={{ top: 8, start: 8 }}>{t("gallery.announced")}</OnPhoto>
                  </View>
                  <View style={{ width: half, overflow: "hidden", borderRadius: theme.radii.md }}>
                    <ProductPhoto
                      url={(item as BuyerPhoto).url}
                      seed={product.id + "b" + i}
                      fit="contain"
                      style={{ flex: 1 }}
                    />
                    <OnPhoto style={{ top: 8, start: 8 }}>{t("gallery.received")}</OnPhoto>
                    {caption(item as BuyerPhoto) ? (
                      <OnPhoto style={{ bottom: 8, start: 8, end: 8 }}>
                        {caption(item as BuyerPhoto)}
                      </OnPhoto>
                    ) : null}
                  </View>
                </View>
              )
            }
          />
        )}
        {/* which photos: the store's or what buyers received */}
        <Glass
          style={{ position: "absolute", top: 12, start: 12, padding: 3, gap: 2 }}
          round={false}
        >
          {GALLERIES.map((g) => {
            const on = kind === g;
            return (
              <Pressable
                key={g}
                testID={`gallery-${g}`}
                accessibilityRole="button"
                aria-selected={on}
                hitSlop={{ top: 8, bottom: 8 }}
                onPress={() => {
                  if (on) return;
                  onKind(g);
                  onIndex(0);
                }}
                style={{
                  height: 30,
                  justifyContent: "center",
                  paddingHorizontal: 10,
                  borderRadius: theme.radii.sm,
                  backgroundColor: on ? theme.colors.onPhoto : "transparent",
                }}
              >
                <Text size={12} weight={700} tone={on ? "mask" : "onPhoto"}>
                  {t(`gallery.${g}`, {
                    n: g === "shop" ? product.photos.length : buyers.length,
                  })}
                </Text>
              </Pressable>
            );
          })}
        </Glass>
        {total > 0 ? (
          <Glass
            style={{
              position: "absolute",
              end: 12,
              bottom: 12,
              paddingHorizontal: 9,
              paddingVertical: 3,
            }}
          >
            <Text face="mono" size={12} tone="onPhoto" accessibilityLiveRegion="polite">
              {kind === "shop"
                ? `${Math.min(index + 1, total)} / ${total}`
                : t("gallery.buyerN", { n: Math.min(index + 1, total), total })}
            </Text>
          </Glass>
        ) : null}
      </View>
      {fact ? (
        <Text testID="photo-fact" size={12} tone="muted" style={{ paddingHorizontal: 16 }}>
          {fact}
        </Text>
      ) : null}
      {data.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
        >
          {data.map((p, i) => (
            <Pressable
              key={p && "id" in p ? p.id : `${kind}-${i}`}
              accessibilityRole="button"
              accessibilityLabel={
                kind === "shop"
                  ? t("photoN", { n: i + 1 })
                  : t("gallery.buyerN", { n: i + 1, total: data.length })
              }
              aria-selected={index === i}
              onPress={() => go(i)}
              style={{
                width: 56,
                height: 56,
                borderRadius: theme.radii.sm,
                overflow: "hidden",
                borderWidth: 2,
                borderColor: index === i ? theme.colors.text : "transparent",
              }}
            >
              <ProductPhoto
                url={p?.thumb_url ?? p?.url}
                seed={product.id + (kind === "shop" ? "" : "b") + i}
                category={kind === "shop" ? product.category_code : undefined}
                style={{ flex: 1 }}
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
