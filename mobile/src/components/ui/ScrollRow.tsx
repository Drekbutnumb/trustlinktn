/**
 * A row that scrolls sideways, once for the whole app (chips, filters, small cards, a Segmented
 * that does not fit): it reaches past its box to the screen's edges (`bleed`, the screen's 16 px
 * gutter), its first item starts in line with the content above and its last one stops 16 px
 * before the edge; while it does not fit, the trailing edge fades into the surface under it, so
 * a word cut there reads as "more this way", not as something broken. The fade sits at the end
 * of the reading direction: right in French, left in Arabic (the row flips by itself).
 */
import { useState, type ReactNode } from "react";
import { ScrollView, View, type StyleProp, type ViewStyle } from "react-native";

import { useAppLocale } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { useSurface, type SurfaceToken } from "./surface";

/** The screen's side gutter: how far a row reaches past its box, and its items' inset. */
export const ROW_BLEED = 16;
/** The trailing fade's width. */
export const ROW_FADE = 24;
/** The fade's steps (2 px each): smooth enough without a gradient package. */
const FADE_STEPS = 12;

export interface ScrollRowProps {
  children: ReactNode;
  /** Space between the items (default 8). */
  gap?: number;
  /** How far the row reaches past its box on each side (default the 16 px gutter; 0 = none). */
  bleed?: number;
  /** The surface the fade melts into (default: the one the row sits on, see `useSurface`). */
  fadeInto?: SurfaceToken;
  /** Cross-axis alignment of the items (default `center`). */
  align?: ViewStyle["alignItems"];
  contentStyle?: StyleProp<ViewStyle>;
  /** Space above and below the items inside the scroll view (a 44 px touch area reaching out). */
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

/**
 * The trailing fade: thin strips from see-through to the surface's colour, laid in a row so that
 * Arabic turns it around by itself. It never takes a touch.
 */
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
        // the reading direction's end, said in physical sides: the browser build places `end` on
        // the right whatever the direction (the app sets `direction`, not I18nManager)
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
            // eased: the last strips are nearly solid, the first nearly clear
            opacity: Math.pow((i + 1) / FADE_STEPS, 1.6),
          }}
        />
      ))}
    </View>
  );
}
