import { useEffect, useState, type ReactNode } from "react";
import { Animated, View } from "react-native";

import { PriceTag } from "@/components/brand";
import { animatedSpring, Card, Kicker, SPRINGS, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import type { BasketGroup, PlacedOrder } from "../../checkout/api";
import { NEXT_STEPS } from "../../checkout/data";
import { modeKey } from "../../logic";
import { StoreLine } from "../extras";
import { warnBox } from "./types";

export function Slip({
  group,
  placed,
  recipient,
  address,
  city,
  govName,
  mode,
  fee,
  totalText,
  filled,
  arrives,
  value,
  tier,
}: {
  group: BasketGroup;
  placed: PlacedOrder | null;
  recipient: string;
  address: string;
  city: string;
  govName: string | null;
  mode: string | null;
  fee: string | null;
  totalText: string;
  filled: number;
  arrives: string | null;
  value: (axis: string, code: string) => string;
  tier: string | null;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const theme = useTheme();
  const [stamp] = useState(() => new Animated.Value(placed ? 1 : 0));
  useEffect(() => {
    if (!placed) return;
    if (theme.reducedMotion) {
      stamp.setValue(1);
      return;
    }
    Animated.spring(stamp, {
      ...animatedSpring(SPRINGS.rise),
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [placed, stamp, theme.reducedMotion]);
  const row = (k: string, body: ReactNode) => (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <Text caps size={11} tone="muted" style={{ width: 52, paddingTop: 2 }}>
        {t(k)}
      </Text>
      <View style={{ flex: 1 }}>{body}</View>
    </View>
  );
  return (
    <Card
      testID="order-slip"
      accessibilityLabel={t("slip.k")}
      style={{ borderStyle: "dashed", borderColor: theme.colors.lineHi, gap: 12 }}
    >
      <View>
        <Kicker header tone="redText">
          {t("slip.k")}
        </Kicker>
        <Text face="mono" weight={700} size={14}>
          {placed ? placed.reference : t("slip.number")}
        </Text>
      </View>
      {row("slip.from", <StoreLine store={group.store} tier={tier} />)}
      {row(
        "slip.to",
        recipient || address || city ? (
          <>
            <Text weight={700}>{recipient}</Text>
            <Text tone="muted" size={13}>
              {[city, govName ?? ""].filter(Boolean).join(", ")}
            </Text>
          </>
        ) : (
          <Dots />
        ),
      )}
      {row(
        "slip.what",
        <View style={{ gap: 6 }}>
          {group.lines.map((l) => (
            <View key={l.id} style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text size={13.5}>
                  {l.quantity} × {l.product.name}
                </Text>
                <Text size={11.5} tone="muted">
                  {Object.entries(l.options ?? {})
                    .map(([a, v]) => value(a, String(v)))
                    .join(", ")}
                </Text>
              </View>
              <Text face="mono" size={13}>
                {formatDinars(l.line_total, locale)}
              </Text>
            </View>
          ))}
        </View>,
      )}
      {row(
        "slip.when",
        mode ? (
          <>
            <Text weight={700}>{arrives ?? t(`modes.${modeKey(mode)}.title`)}</Text>
            <Text tone="muted" size={13}>
              {t(`modes.${modeKey(mode)}.title`)}
              {fee !== null ? ` · ${formatDinars(fee, locale)} ${t("dt")}` : ""}
            </Text>
          </>
        ) : (
          <Dots />
        ),
      )}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
          paddingTop: 10,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text caps size={11} tone="muted">
            {t("slip.toCourier")}
          </Text>
          {fee !== null ? (
            <Text size={12} tone="muted">
              {t("slip.split", {
                sub: formatDinars(group.subtotal, locale),
                fee: formatDinars(fee, locale),
              })}
            </Text>
          ) : null}
        </View>
        <PriceTag amount={totalText} unit={t("dt")} />
      </View>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Text size={11.5} tone="muted" style={{ flex: 1 }}>
            {t("slip.filled", { n: filled })}
          </Text>
          <Text size={11.5} tone="muted">
            {t("slip.nothingNow")}
          </Text>
        </View>
        <View
          style={{ flexDirection: "row", gap: 4 }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: i < filled ? theme.colors.text : theme.colors.line,
              }}
            />
          ))}
        </View>
      </View>
      <Animated.View
        testID="order-stamp"
        style={{
          height: 64,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderStyle: "dashed",
          alignItems: "center",
          justifyContent: "center",
          borderColor: placed ? theme.colors.green : theme.colors.line,
          transform: placed
            ? [
                { rotate: "-4deg" },
                { scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [1.6, 1] }) },
              ]
            : [],
          opacity: placed ? stamp : 1,
        }}
      >
        <Text caps size={11} tone={placed ? "green" : "muted"}>
          {placed ? t("slip.stamp") : t("slip.stampEmpty")}
        </Text>
      </Animated.View>
    </Card>
  );
}

function Dots() {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 112,
        height: 12,
        borderBottomWidth: 1,
        borderStyle: "dotted",
        borderColor: theme.colors.lineHi,
      }}
    />
  );
}

export function Done({ store, dayWord }: { store: string; dayWord: string }) {
  const t = useTranslations("checkout");
  const theme = useTheme();
  return (
    <View testID="checkout-done" style={{ gap: 10 }}>
      <Kicker header tone="green">
        {t("done.k")}
      </Kicker>
      <Text face="display" weight={700} size={21}>
        {t("done.title", { store })}
      </Text>
      <Text size={13.5} tone="muted">
        {t("done.text")}
      </Text>
      <View style={{ gap: 10, marginTop: 4 }}>
        {NEXT_STEPS.map((k, i) => (
          <View key={k} style={{ flexDirection: "row", gap: 10 }}>
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                borderWidth: 1,
                borderColor: i === 0 ? theme.colors.red : theme.colors.lineHi,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text size={11.5} weight={700} tone={i === 0 ? "redText" : "muted"}>
                {i + 1}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text weight={700} size={13.5}>
                {t(`done.next.${k}.b`, { store })}
              </Text>
              <Text size={13} tone="muted">
                {t(`done.next.${k}.text`, { day: dayWord })}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <View style={warnBox(theme)}>
        <Text size={13}>{t("done.phone", { day: dayWord, store })}</Text>
      </View>
    </View>
  );
}
