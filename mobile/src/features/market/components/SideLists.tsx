/**
 * The website's right column of the Marché, at the end of the phone's list: signed in, my questions
 * to stores, what I opened lately, the ways to my saved things and saved searches; for everyone,
 * "Acheter ici, c'est" (three facts).
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { ProductPhoto } from "@/components/brand";
import { Card, Divider, Label, ListRow, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { getSide, type Side } from "../api";
import { BUY_FACTS } from "../data";

export function SideLists({ onOpen, round }: { onOpen: (id: string) => void; round: number }) {
  const t = useTranslations("market");
  const locale = useLocale();
  const theme = useTheme();
  const [side, setSide] = useState<Side | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getSide(c.signal).then(setSide, () => undefined);
    return () => c.abort();
  }, [round]);

  return (
    <View style={{ gap: 16 }} testID="market-side">
      {side && side.questions.length ? (
        <View style={{ gap: 8 }}>
          <Label>{t("side.questions")}</Label>
          <Card padded={false}>
            {side.questions.map((q, i) => (
              <View key={q.product.id + q.asked_at}>
                {i > 0 ? <Divider inset={14} /> : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpen(q.product.id)}
                  style={({ pressed }) => ({
                    minHeight: 52,
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    gap: 2,
                    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  })}
                >
                  <Text weight={700} size={14} numberOfLines={1}>
                    {q.product.name}
                  </Text>
                  <Text size={12.5} tone={q.answered ? "green" : "muted"} numberOfLines={1}>
                    {q.product.store.name} · {q.answered ? t("side.answered") : t("side.waiting")}
                  </Text>
                </Pressable>
              </View>
            ))}
          </Card>
        </View>
      ) : null}
      {side && side.recent.length ? (
        <View style={{ gap: 8 }}>
          <Label>{t("side.recent")}</Label>
          <Card padded={false}>
            {side.recent.map((p, i) => (
              <View key={p.id}>
                {i > 0 ? <Divider inset={66} /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={p.name}
                  onPress={() => onOpen(p.id)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 56,
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  })}
                >
                  <ProductPhoto
                    url={p.photos[0]?.thumb_url ?? p.photos[0]?.url ?? null}
                    seed={p.id}
                    category={p.category_code}
                    style={{ width: 40, height: 40, borderRadius: theme.radii.sm }}
                  />
                  <Text weight={700} size={13.5} numberOfLines={1} style={{ flex: 1 }}>
                    {p.name}
                  </Text>
                  <Text face="mono" size={12.5}>
                    {formatDinars(p.promo_price ?? p.price, locale)}
                  </Text>
                </Pressable>
              </View>
            ))}
          </Card>
        </View>
      ) : null}
      <Card padded={false}>
        <ListRow
          icon="bookmark"
          title={t("side.saved")}
          onPress={() => router.push(ROUTES.saved as Href)}
        />
        <Divider inset={44} />
        <ListRow
          icon="search"
          title={t("side.searches")}
          onPress={() => router.push(`${ROUTES.saved}?kind=search` as Href)}
        />
      </Card>
    </View>
  );
}

/** "Acheter ici, c'est": paid at delivery, every order leaves a trace, the same level for all. */
export function BuyFacts() {
  const t = useTranslations("market.buy");
  return (
    <View style={{ gap: 10 }}>
      <Label accessibilityRole="header">{t("k")}</Label>
      {BUY_FACTS.map((k) => (
        <Text key={k} size={13.5} lineHeight={20}>
          <Text size={13.5} weight={700}>
            {t(`${k}.b`)}
          </Text>{" "}
          <Text size={13.5} tone="textSoft">
            {t(`${k}.text`)}
          </Text>
        </Text>
      ))}
      {/* every verified store that chose to be listed, both kinds side by side */}
      <Pressable
        accessibilityRole="link"
        testID="market-directory"
        onPress={() => router.push(ROUTES.stores as Href)}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: "center",
          alignSelf: "flex-start",
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Text size={13.5} weight={700}>
          {t("directory")} ›
        </Text>
      </Pressable>
    </View>
  );
}
