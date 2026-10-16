/**
 * The size guide a store wrote (`size_guide`: unit, columns, rows; the website's window table):
 * "Guide des tailles" (or "des pointures" for shoes), the chosen size said in red, and the free
 * option line ("Gravure : prénom · initiales"). Wide tables scroll sideways.
 */
import { ScrollView, View } from "react-native";

import { SectionLabel, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { Product } from "../api";
import { guideHit } from "../logic";
import { sizeGuideOf } from "../web/rules";

const CELL = 76;

export function SizeGuide({
  product,
  chosen,
}: {
  product: Product;
  chosen: Record<string, string>;
}) {
  const t = useTranslations("market.window");
  const theme = useTheme();
  const guide = sizeGuideOf(product.size_guide);
  const shoes = product.axes.some((a) => a.code === "size_shoes");
  const free =
    product.free_option && product.free_option.values.length ? product.free_option : null;
  if (!guide && !free) return null;
  return (
    <View style={{ gap: 12 }}>
      {free ? (
        <Text size={13} testID="free-option">
          <Text size={13} tone="muted">
            {free.name} :
          </Text>{" "}
          <Text size={13} weight={700}>
            {free.values.join(" · ")}
          </Text>
        </Text>
      ) : null}
      {guide ? (
        <View testID="size-guide" style={{ gap: 8 }}>
          <SectionLabel>{shoes ? t("guide.shoes") : t("guide.title")}</SectionLabel>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{
              borderWidth: 1,
              borderColor: theme.colors.line2,
              borderRadius: theme.radii.md,
            }}
          >
            <View>
              {[guide.columns, ...guide.rows].map((r, ri) => (
                <View
                  key={ri}
                  style={{
                    flexDirection: "row",
                    borderTopWidth: ri > 0 ? 1 : 0,
                    borderTopColor: theme.colors.line2,
                    backgroundColor: ri === 0 ? theme.colors.panel2 : "transparent",
                  }}
                >
                  {r.map((c, ci) => {
                    const hit = ri > 0 && ci > 0 && guideHit(c, chosen);
                    return (
                      <Text
                        key={ci}
                        face={ci === 0 ? "sans" : "mono"}
                        size={12}
                        weight={ri === 0 || ci === 0 ? 600 : 400}
                        tone={hit ? "redText" : ci === 0 ? "muted" : "text"}
                        style={{ width: CELL, paddingHorizontal: 10, paddingVertical: 8 }}
                      >
                        {c}
                      </Text>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
          {guide.unit ? (
            <Text size={12} tone="muted">
              {t("guide.note", { unit: guide.unit })}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
