import { useState, type ReactNode } from "react";
import { ScrollView, View, type StyleProp, type ViewStyle } from "react-native";

import { useAppLocale } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { useSurface, type SurfaceToken } from "./surface";

export const ROW_BLEED = 16;
export const ROW_FADE = 24;
const FADE_STEPS = 12;

export interface ScrollRowProps {
  children: ReactNode;
  gap?: number;
  bleed?: number;
  fadeInto?: SurfaceToken;
  align?: ViewStyle["alignItems"];
  contentStyle?: StyleProp<ViewStyle>;
  padY?: number;
  accessibilityLabel?: string;
  testID?: string;
}

export function ScrollRow({
  children,
  gap = 8,
  bleed = ROW_BLEED,
  fadeInto,
  align = "center",
  contentStyle,
  padY = 0,
  accessibilityLabel,
  testID,
}: ScrollRowProps) {
  const surface = useSurface();
  const [box, setBox] = useState(0);
  const [content, setContent] = useState(0);
  const scrolls = box > 0 && content > box + 1;
  return (
    <View style={{ marginHorizontal: -bleed, marginVertical: -padY }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={{ flexGrow: 0 }}
        onLayout={(e) => setBox(Math.round(e.nativeEvent.layout.width))}
        onContentSizeChange={(w) => setContent(Math.round(w))}
        contentContainerStyle={[
          { paddingHorizontal: bleed, paddingVertical: padY, gap, alignItems: align },
          contentStyle,
        ]}
      >
        {children}
      </ScrollView>
      {scrolls ? <EdgeFade into={fadeInto ?? surface} /> : null}
    </View>
  );
}

export function EdgeFade({ into, width = ROW_FADE }: { into: SurfaceToken; width?: number }) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const step = width / FADE_STEPS;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        ...(rtl ? { left: 0 } : { right: 0 }),
        width,
        flexDirection: "row",
        pointerEvents: "none",
      }}
    >
      {Array.from({ length: FADE_STEPS }, (_, i) => (
        <View
          key={i}
          style={{
            width: step,
            backgroundColor: t.colors[into],
            opacity: Math.pow((i + 1) / FADE_STEPS, 1.6),
          }}
        />
      ))}
    </View>
  );
}
