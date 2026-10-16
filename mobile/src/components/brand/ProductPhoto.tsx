import { Image } from "expo-image";
import { useId } from "react";
import {
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

import { Icon } from "@/components/ui/Icon";
import { useTheme } from "@/theme";

import { categoryIcon, mediaUrl, tintOf, tintTokens } from "./product";

export interface ProductPhotoProps {
  /** The photo's URL (a thumbnail or the full one; relative ones are the API's); none = the placeholder. */
  url?: string | null;
  /** Seeds the placeholder's tint (the product id). */
  seed: string;
  /**
   * The product's category: its line icon on the placeholder (`null` = a tag). Left out, the
   * placeholder has no icon (the website's rule).
   */
  category?: string | null;
  /** Keep the photo's real shape or fill the box. */
  fit?: "cover" | "contain";
  /** Sold out: the photo fades (drawing "Épuisé"). */
  dim?: boolean;
  /** A square of this size (a thumbnail); or `width` / `height`; or a `style` that sizes it. */
  size?: number;
  width?: DimensionValue;
  height?: DimensionValue;
  /** The corner radius (default `md` for a sized thumbnail, none for a box sized by its parent). */
  radius?: number;
  /** The placeholder icon's size (default: 42 % of a thumbnail, else 36 as on the website). */
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * A product photo, or its placeholder in a store tint (the light tint to the deep one, lit from
 * the top corner) with the category's line icon. Decorative: the name is always printed next to it.
 */
export function ProductPhoto({
  url,
  seed,
  category,
  fit = "cover",
  dim = false,
  size,
  width,
  height,
  radius,
  iconSize,
  style,
}: ProductPhotoProps) {
  const t = useTheme();
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { hi, deep } = tintTokens(tintOf(seed || "0"));
  const base = t.colors[hi];
  const src = mediaUrl(url);
  const sized = size !== undefined || width !== undefined || height !== undefined;
  const icon = iconSize ?? (size !== undefined ? Math.round(size * 0.42) : 36);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          overflow: "hidden",
          backgroundColor: src ? t.colors.mask : t.colors[deep],
          width: size ?? width,
          height: size ?? height,
          borderRadius: radius ?? (sized ? t.radii.md : undefined),
          opacity: dim ? 0.6 : 1,
        },
        style,
      ]}
    >
      {src ? (
        <Image
          source={{ uri: src }}
          style={StyleSheet.absoluteFill}
          contentFit={fit}
          transition={t.reducedMotion ? 0 : t.durations.fast}
          recyclingKey={src}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <>
          <Svg
            style={StyleSheet.absoluteFill}
            width="100%"
            height="100%"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient id={`l${gid}`} x1="0.3" y1="0" x2="0.7" y2="1">
                <Stop offset="0" stopColor={base} />
                <Stop offset="1" stopColor={t.colors[deep]} />
              </LinearGradient>
              <RadialGradient id={`r${gid}`} cx="30" cy="20" r="70" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={base} stopOpacity={0.85} />
                <Stop offset="1" stopColor={base} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill={`url(#l${gid})`} />
            <Rect x="0" y="0" width="100" height="100" fill={`url(#r${gid})`} />
          </Svg>
          {category !== undefined ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                { alignItems: "center", justifyContent: "center", opacity: 0.85 },
              ]}
            >
              <Icon name={categoryIcon(category)} size={icon} strokeWidth={1.4} tone="onPhoto" />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
