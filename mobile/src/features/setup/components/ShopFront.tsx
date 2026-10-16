import { useEffect, useState } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import Svg, { Polygon, Rect } from "react-native-svg";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { shutterPercent, type Stage } from "../web/data";
import { useTint } from "./parts";

/** The shop window's height (drawing `.window`: 132 px) and the shutter's slats (every 10 px). */
const WINDOW_H = 132;
const SLATS = Array.from({ length: Math.ceil(WINDOW_H / 10) }, (_, i) => i);
/** The awning's stripes (drawing: 22 px each, a point under each). */
const STRIPES = Array.from({ length: 12 }, (_, i) => i);

export interface ShopFrontProps {
  name: string;
  stage: Stage;
  /** Steps of the set-up done (0-4). */
  done: number;
}

/**
 * The shop front (drawing `ob-front`): the sign, the awning in the store's tint, the window with
 * three goods and the shutter. Locked: shutter down and a padlock; then the shutter rises 22 % per
 * step done, the sign lights up when all four are done, and it is up once the store is open.
 */
export function ShopFront({ name, stage, done }: ShopFrontProps) {
  const t = useTheme();
  const tint = useTint();
  const tr = useTranslations("setup.front");
  const isOpen = stage === 3;
  const lit = isOpen || (stage === 2 && done >= 4);
  const pct = shutterPercent(stage, done);
  // how far down the shutter comes (px): it rolls up and down as a whole (a transform, the
  // native driver), never resized
  const [drop] = useState(() => new Animated.Value((WINDOW_H * pct) / 100));

  useEffect(() => {
    const to = (WINDOW_H * pct) / 100;
    if (t.reducedMotion) {
      drop.setValue(to);
      return;
    }
    Animated.timing(drop, {
      toValue: to,
      duration: 1000,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [pct, drop, t.reducedMotion]);

  const note =
    stage === 1
      ? tr("noteLocked")
      : isOpen
        ? tr("noteOpen")
        : done >= 4
          ? tr("noteReady")
          : tr("noteSteps");
  const pctLabel = stage === 1 ? tr("pctLocked") : isOpen ? tr("pctOpen") : tr("pct", { done });

  return (
    <View
      testID="shop-front"
      accessibilityLabel={`${name} · ${isOpen ? tr("open") : tr("closed")} · ${pctLabel}`}
      style={{
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        borderBottomLeftRadius: t.radii.lg,
        borderBottomRightRadius: t.radii.lg,
        backgroundColor: t.colors.panel,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          height: 46,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 9,
          paddingHorizontal: 12,
        }}
      >
        <Icon name="storefront" size={18} tone={lit ? "text" : "muted"} />
        <Text
          face="display"
          weight={700}
          size={19}
          tone={lit ? "text" : "muted"}
          numberOfLines={1}
          style={
            lit
              ? {
                  textShadowColor: tint.stx,
                  textShadowRadius: 18,
                  textShadowOffset: { width: 0, height: 0 },
                }
              : null
          }
        >
          {name}
        </Text>
      </View>

      {/* the awning: tint stripes, each with its point */}
      <Svg width="100%" height={22} viewBox="0 0 240 22" preserveAspectRatio="none">
        {STRIPES.map((i) => (
          <Polygon
            key={i}
            points={`${i * 20},0 ${i * 20 + 20},0 ${i * 20 + 20},13.6 ${i * 20 + 10},22 ${i * 20},13.6`}
            fill={tint.st}
            opacity={i % 2 === 0 ? 1 : 0.3}
          />
        ))}
        <Rect x={0} y={0} width={240} height={1} fill={tint.st} />
      </Svg>

      <View
        style={{
          height: WINDOW_H,
          marginHorizontal: 16,
          marginTop: 12,
          marginBottom: 14,
          borderWidth: 1,
          borderColor: t.colors.lineHi,
          borderRadius: t.radii.md,
          backgroundColor: t.colors.input,
          overflow: "hidden",
        }}
      >
        {lit ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              start: 0,
              end: 0,
              bottom: 0,
              backgroundColor: tint.stx,
              opacity: 0.16,
            }}
          />
        ) : null}
        <View
          style={{
            position: "absolute",
            top: 0,
            start: 0,
            end: 0,
            bottom: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 18,
          }}
        >
          <Icon name="dress" size={30} strokeWidth={1.3} tone="muted" />
          <Icon name="tag" size={30} strokeWidth={1.3} color={tint.stx} />
          <Icon name="orders" size={30} strokeWidth={1.3} tone="muted" />
        </View>
        <View
          style={{
            position: "absolute",
            end: 10,
            bottom: 10,
            zIndex: 3,
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderWidth: 1.5,
            borderColor: isOpen ? t.colors.green : t.colors.muted,
            borderRadius: t.radii.xs,
            backgroundColor: t.colors.paper,
            transform: [{ rotate: "-4deg" }],
          }}
        >
          <Text
            face="mono"
            weight={700}
            size={10}
            tone={isOpen ? "green" : "muted"}
            style={{ letterSpacing: 1.4 }}
          >
            {isOpen ? tr("open") : tr("closed")}
          </Text>
        </View>
        <Animated.View
          testID="shop-shutter"
          style={{
            position: "absolute",
            top: 0,
            start: 0,
            end: 0,
            height: WINDOW_H,
            transform: [{ translateY: Animated.subtract(drop, WINDOW_H) }],
            zIndex: 2,
            overflow: "hidden",
            backgroundColor: t.colors.panel2,
            borderBottomWidth: pct > 0 ? 4 : 0,
            borderBottomColor: t.colors.lineHi,
          }}
        >
          {SLATS.map((i) => (
            <View
              key={i}
              style={{
                position: "absolute",
                top: i * 10 + 9,
                start: 0,
                end: 0,
                height: 1,
                backgroundColor: t.colors.lineHi,
              }}
            />
          ))}
        </Animated.View>
        {stage === 1 ? (
          <View
            style={{
              position: "absolute",
              top: WINDOW_H / 2 - 27,
              alignSelf: "center",
              zIndex: 3,
              width: 54,
              height: 54,
              borderRadius: 27,
              borderWidth: 1.5,
              borderColor: t.colors.lineHi,
              backgroundColor: t.colors.paper,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="padlock" size={22} strokeWidth={2.2} tone="warnText" />
          </View>
        ) : null}
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 16,
          paddingBottom: 14,
        }}
      >
        <Text size={12.5} tone="muted" style={{ flex: 1 }}>
          {note}
        </Text>
        <Text face="mono" weight={700} size={12}>
          {pctLabel}
        </Text>
      </View>
    </View>
  );
}
