import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { productHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { num, obj, photoOf, str, type Any } from "../logic";
import { label } from "../store/rules";

export type CardSize = "md" | "sm" | "lg" | "look" | "row" | "wide" | "post";

/**
 * One product as the Marché shows it (photo, price tag, name, category, how many ordered), the
 * website's store ProductCard. The card opens the product; `onPin` (the owner's display sheet)
 * adds the "À la une" toggle; `actions` (the owner's tools: who waits for it, "Modifier",
 * "Publier") sit under it. `sm` is the small card of three a row, `look` the lookbook's tall one.
 */
export function ProductCard({
  p,
  size = "md",
  badge,
  names,
  pinned,
  onPin,
  actions,
  style,
}: {
  p: Any;
  size?: CardSize;
  badge?: string | null;
  /** Category names by code (the page's categories: {fr, ar, en}). */
  names?: Record<string, unknown>;
  pinned?: boolean;
  onPin?: () => void;
  actions?: ReactNode;
  style?: ViewStyle;
}) {
  const t = useTranslations("store");
  const locale = useLocale();
  const theme = useTheme();
  const id = str(p.id);
  const price = p.promo_price ?? p.price;
  const priceText = price != null ? formatDinars(price as string | number, locale) : "";
  const ordered = num(p.ordered_count) || num(p.orders_count);
  const code = str(p.category_code) || str(obj(p.category).code);
  const category = label(names?.[code], locale);
  const sub = [category, ordered ? t("ordered", { n: ordered }) : ""].filter(Boolean).join(" · ");
  const open = () => router.push(productHref(id) as Href);
  const horizontal = size === "row" || size === "wide" || size === "post";
  const small = size === "sm";

  const photo = (
    <View
      style={
        size === "row"
          ? { width: 56, height: 56, borderRadius: theme.radii.md, overflow: "hidden" }
          : size === "wide"
            ? { width: "44%", aspectRatio: 1 }
            : size === "post"
              ? { width: 104, aspectRatio: 4 / 5 }
              : { width: "100%", aspectRatio: size === "lg" ? 5 / 4 : size === "look" ? 4 / 5 : 1 }
      }
    >
      <ProductPhoto
        url={photoOf(p) || null}
        seed={id}
        category={code || null}
        dim={p.sold_out === true}
        iconSize={size === "row" ? 22 : size === "lg" || size === "look" ? 48 : small ? 24 : 34}
        style={{ width: "100%", height: "100%" }}
      />
      {badge ? (
        <View
          style={{
            position: "absolute",
            top: 9,
            start: 9,
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: theme.radii.xs,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            backgroundColor: theme.colors.header,
          }}
        >
          <Text caps size={10} weight={700}>
            {badge}
          </Text>
        </View>
      ) : null}
      {size !== "row" && priceText ? (
        <View style={{ position: "absolute", start: 0, bottom: small ? 6 : 10 }}>
          <PriceTag amount={priceText} unit={t("dt")} size="sm" />
        </View>
      ) : null}
    </View>
  );

  return (
    <View
      testID="store-product"
      style={[
        {
          overflow: "hidden",
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.panel,
        },
        style,
      ]}
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t("openProduct", { name: str(p.name) })}
        onPress={open}
        style={({ pressed }) => ({
          flexDirection: horizontal ? "row" : "column",
          alignItems: size === "row" ? "center" : "stretch",
          gap: size === "row" ? 12 : 0,
          padding: size === "row" ? 10 : 0,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        {photo}
        <View
          style={{
            flex: horizontal ? 1 : undefined,
            minWidth: 0,
            padding: size === "row" ? 0 : small ? 8 : 12,
            gap: 2,
          }}
        >
          <Text
            size={size === "lg" || size === "look" ? 16 : small ? 12.5 : 14.5}
            weight={700}
            numberOfLines={size === "md" || small ? 1 : 2}
          >
            {str(p.name)}
          </Text>
          {sub ? (
            <Text size={small ? 11 : 12} tone="muted" numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        {size === "row" && priceText ? (
          <PriceTag amount={priceText} unit={t("dt")} size="sm" />
        ) : null}
      </Pressable>
      {actions ? (
        <View
          testID="store-product-tools"
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: small ? 8 : 10,
            paddingBottom: 10,
            paddingTop: size === "row" ? 0 : 2,
          }}
        >
          {actions}
        </View>
      ) : null}
      {onPin ? (
        <Pressable
          testID="store-pin"
          accessibilityRole="button"
          aria-selected={!!pinned}
          onPress={onPin}
          hitSlop={8}
          style={{
            position: "absolute",
            top: 8,
            end: 8,
            height: 32,
            justifyContent: "center",
            paddingHorizontal: 9,
            borderRadius: theme.radii.sm,
            borderWidth: 1,
            borderColor: pinned ? theme.colors.text : theme.colors.lineHi,
            backgroundColor: pinned ? theme.colors.text : theme.colors.header,
          }}
        >
          <Text size={11.5} weight={700} tone={pinned ? "bg" : "text"}>
            {t(pinned ? "display.pinned" : "display.pin")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
