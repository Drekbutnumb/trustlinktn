/**
 * The product's photos on black (the website's stage: the big photo in its real shape and its
 * thumbnails): swipe between them, tap a thumbnail to jump, "n / total" on the photo.
 */
import { useRef } from "react";
import { FlatList, Pressable, ScrollView, View, useWindowDimensions } from "react-native";

import { ProductPhoto } from "@/components/brand";
import { Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { Product } from "../api";
import { Glass } from "./parts";

type Photo = Product["photos"][number];

export function Gallery({
  product,
  index,
  onIndex,
}: {
  product: Product;
  index: number;
  onIndex: (i: number) => void;
}) {
  const t = useTranslations("market.window");
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<Photo | null>>(null);
  const photos: (Photo | null)[] = product.photos.length ? product.photos : [null];
  const height = Math.round(width * 1.05);
  const total = Math.max(1, product.photos.length);

  const go = (i: number) => {
    onIndex(i);
    list.current?.scrollToOffset({ offset: i * width, animated: !theme.reducedMotion });
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ width, height, backgroundColor: theme.colors.mask }}>
        <FlatList
          ref={list}
          data={photos}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(p, i) => p?.id ?? `none-${i}`}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const i = Math.round(e.nativeEvent.contentOffset.x / width);
            if (i !== index && i >= 0 && i < photos.length) onIndex(i);
          }}
          renderItem={({ item, index: i }) => (
            <ProductPhoto
              url={item?.url}
              seed={product.id + i}
              category={product.category_code}
              fit="contain"
              dim={product.sold_out}
              style={{ width, height }}
            />
          )}
        />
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
            {Math.min(index + 1, total)} / {total}
          </Text>
        </Glass>
      </View>
      {photos.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
        >
          {photos.map((p, i) => (
            <Pressable
              key={p?.id ?? i}
              accessibilityRole="button"
              accessibilityLabel={t("photoN", { n: i + 1 })}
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
                seed={product.id + i}
                category={product.category_code}
                style={{ flex: 1 }}
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
