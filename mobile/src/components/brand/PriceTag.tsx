import { View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Polygon } from "react-native-svg";

import { Text } from "@/components/ui/Text";
import { useAppLocale } from "@/lib/i18n";
import { useTheme } from "@/theme";

const SIZES = {
  sm: { h: 24, pad: 5, end: 9, font: 13 },
  md: { h: 32, pad: 8, end: 12, font: 17 },
} as const;

const POINT = 10;

export interface PriceTagProps {
  amount: string;
  unit: string;
  label?: string;
  size?: keyof typeof SIZES;
  style?: StyleProp<ViewStyle>;
}

export function PriceTag({ amount, unit, label, size = "md", style }: PriceTagProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const s = SIZES[size];
  return (
    <View
      accessible
      accessibilityLabel={label ?? `${amount} ${unit}`}
      style={[{ flexDirection: "row", alignSelf: "flex-start", height: s.h }, style]}
    >
      <Svg width={POINT} height={s.h} style={rtl ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Polygon points={`${POINT},0 ${POINT},${s.h} 0,${s.h / 2}`} fill={t.colors.text} />
      </Svg>
      <View
        style={{
          height: s.h,
          flexDirection: "row",
          alignItems: "center",
          gap: 3,
          paddingStart: s.pad,
          paddingEnd: s.end,
          backgroundColor: t.colors.text,
          borderTopEndRadius: t.radii.xs,
          borderBottomEndRadius: t.radii.xs,
        }}
      >
        <Text
          face="mono"
          weight={700}
          size={s.font}
          tone="bg"
          lineHeight={s.h - 4}
          numberOfLines={1}
        >
          {amount}
        </Text>
        <Text face="mono" weight={700} size={10.5} tone="bg" lineHeight={s.h - 4}>
          {unit}
        </Text>
      </View>
      <View
        style={{
          position: "absolute",
          start: POINT - 2,
          top: s.h / 2 - 2.5,
          width: 5,
          height: 5,
          borderRadius: 2.5,
          backgroundColor: t.colors.bg,
        }}
      />
    </View>
  );
}
