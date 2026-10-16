/**
 * "Reçu comme sur la photo : 9 acheteurs sur 10" with its ten squares (drawing home-desktop, the
 * card and the product), or "Pas encore assez de commandes" below the minimum of answers. The "?"
 * (or the link on the product) opens "D'où vient ce chiffre." The store can't change it. The
 * website's AsPicturedMeter.
 */
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { AsPictured } from "../api";
import { AS_PICTURED_SQUARES, picturedSquares } from "../web/rules";

export function AsPicturedMeter({
  data,
  size = "sm",
  why: whyStyle = "dot",
  onBuyers,
  buyersLabel,
}: {
  data: AsPictured | null | undefined;
  size?: "sm" | "md";
  /** `dot`: a small "?" (the card); `link`: "D'où vient ce chiffre ?" under it (the product). */
  why?: "dot" | "link";
  /** The product: the row opens "Les acheteurs". */
  onBuyers?: () => void;
  buyersLabel?: string;
}) {
  const t = useTranslations("market.pictured");
  const theme = useTheme();
  const [why, setWhy] = useState(false);
  const on = picturedSquares(data);
  const known = on !== null;
  const yes = data?.yes ?? 0;
  const answered = data?.answered ?? 0;
  const square = size === "md" ? 10 : 9;
  const text = size === "md" ? 13 : 12.5;

  const squares = (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={known ? t("aria", { yes, answered }) : t("none")}
      style={{ flexDirection: "row", gap: 2, opacity: known ? 1 : 0.6 }}
    >
      {Array.from({ length: AS_PICTURED_SQUARES }, (_, i) => (
        <View
          key={i}
          style={{
            width: square,
            height: square,
            borderRadius: 2,
            backgroundColor: known && i < (on ?? 0) ? theme.colors.green : theme.colors.lineHi,
          }}
        />
      ))}
    </View>
  );
  const words = (
    <Text size={text} style={{ flex: 1, minWidth: 0 }}>
      <Text size={text} weight={700}>
        {known ? t("label") : t("none")}
      </Text>{" "}
      <Text size={text} tone="muted">
        {known ? t("sub", { yes, answered }) : t(size === "md" ? "noneShort" : "noneSub")}
      </Text>
    </Text>
  );

  return (
    <View testID="as-pictured" style={{ gap: 6 }}>
      {onBuyers ? (
        <Pressable
          accessibilityRole="button"
          onPress={onBuyers}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: 44,
            marginHorizontal: -8,
            paddingHorizontal: 8,
            borderRadius: theme.radii.md,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          {squares}
          {words}
          {buyersLabel ? (
            <Text size={12.5} weight={600} tone="muted">
              {buyersLabel} ›
            </Text>
          ) : null}
        </Pressable>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {squares}
          {words}
          {whyStyle === "dot" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("why")}
              aria-expanded={why}
              hitSlop={12}
              onPress={() => setWhy(!why)}
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                borderWidth: 1,
                borderColor: theme.colors.lineHi,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text face="mono" size={11} weight={600} tone="muted">
                ?
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
      {whyStyle === "link" ? (
        <Pressable
          accessibilityRole="button"
          aria-expanded={why}
          hitSlop={{ top: 12, bottom: 12 }}
          onPress={() => setWhy(!why)}
          style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4 }}
        >
          <Icon name="info" size={13} tone="muted" />
          <Text size={12.5} weight={700} style={{ textDecorationLine: "underline" }}>
            {why ? t("whyHide") : t("why")}
          </Text>
        </Pressable>
      ) : null}
      {why ? (
        <View
          testID="pictured-why"
          style={{
            borderWidth: 1,
            borderColor: theme.colors.line2,
            borderRadius: theme.radii.md,
            backgroundColor: theme.colors.input,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text size={12.5} tone="muted" lineHeight={19}>
            <Text size={12.5} weight={700}>
              {t("whyB")}
            </Text>{" "}
            {t("whyText", { n: data?.minimum ?? 3 })}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
