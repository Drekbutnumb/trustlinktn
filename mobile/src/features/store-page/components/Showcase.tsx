import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { SectionLabel, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { postHref } from "@/lib/routes";
import { useTheme, type ThemeColors } from "@/theme";

import { list, obj, str, type Any } from "../logic";
import { blockOrder } from "../store/rules";
import { EmptyLine } from "./bits";
import { ProductCard } from "./ProductCard";

/**
 * "Vitrine" (drawing store-desktop) on the phone: the blocks the store puts forward, in its order.
 * "À la une" (a big card and two rows), "Nouveautés" (a row to swipe), "Les plus commandés" (a
 * numbered list), "Dernières publications" (the latest one, whole). Every number is a fact;
 * nothing is paid, nothing is "recommended".
 */
export function Showcase({
  page,
  tint,
  onAll,
  onPosts,
}: {
  page: Any;
  tint: keyof ThemeColors;
  onAll: () => void;
  onPosts: () => void;
}) {
  const t = useTranslations("store.showcase");
  const format = useFormatter();
  const theme = useTheme();
  const [now] = useState(() => Date.now());
  const s = obj(page.showcase);
  const names = Object.fromEntries(list(page.categories).map((c) => [str(c.code), c.name]));
  const order = blockOrder(list(s.blocks).map((b) => String(b)));
  const pinned = list(s.pinned);
  const fresh = list(s.new);
  const top = list(s.most_ordered);
  const posts = list(s.latest_posts);
  if (!pinned.length && !fresh.length && !top.length && !posts.length) {
    return <EmptyLine text={t("empty")} testID="showcase-empty" />;
  }
  return (
    <View style={{ gap: 26 }} testID="showcase">
      {order.map((b) =>
        b === "pinned" && pinned.length ? (
          <View key={b} style={{ gap: 12 }}>
            <SectionLabel tone="faint" dot={tint} dotShape="square">
              {t("pinned")}
            </SectionLabel>
            <ProductCard names={names} p={pinned[0]!} size="lg" badge={t("pinBadge")} />
            {pinned.slice(1, 3).map((p) => (
              <ProductCard key={str(p.id)} names={names} p={p} size="wide" badge={t("pinBadge")} />
            ))}
          </View>
        ) : b === "new" && fresh.length ? (
          <View key={b} style={{ gap: 12 }}>
            <SectionLabel
              tone="faint"
              dot={tint}
              dotShape="square"
              action={t("allProducts")}
              onAction={onAll}
            >
              {t("new")}
            </SectionLabel>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={168}
              decelerationRate="fast"
              contentContainerStyle={{ gap: 12, paddingEnd: 4 }}
            >
              {fresh.slice(0, 6).map((p) => (
                <ProductCard
                  key={str(p.id)}
                  names={names}
                  p={p}
                  badge={t("newBadge")}
                  style={{ width: 156 }}
                />
              ))}
            </ScrollView>
          </View>
        ) : b === "most_ordered" && top.length ? (
          <View key={b} style={{ gap: 12 }}>
            <SectionLabel tone="faint" dot={tint} dotShape="square">
              {t("mostOrdered")}
            </SectionLabel>
            <View style={{ gap: 8 }}>
              {top.slice(0, 3).map((p, i) => (
                <View
                  key={str(p.id)}
                  style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
                >
                  <Text face="mono" size={18} tone="muted" style={{ width: 28 }}>
                    {String(i + 1).padStart(2, "0")}
                  </Text>
                  <ProductCard names={names} p={p} size="row" style={{ flex: 1 }} />
                </View>
              ))}
            </View>
          </View>
        ) : b === "latest_posts" && posts.length ? (
          <View key={b} style={{ gap: 12 }}>
            <SectionLabel
              tone="faint"
              dot={tint}
              dotShape="square"
              action={t("allPosts")}
              onAction={onPosts}
            >
              {t("latestPosts")}
            </SectionLabel>
            {posts.slice(0, 1).map((p) => {
              const shared = obj(p.shared_product);
              return (
                <View
                  key={str(p.id)}
                  style={{
                    gap: 8,
                    padding: 16,
                    borderRadius: theme.radii.lg,
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    backgroundColor: theme.colors.panel,
                  }}
                >
                  <Text size={12} tone="muted">
                    {str(p.created_at) ? format.relativeTime(new Date(str(p.created_at)), now) : ""}
                    {str(obj(p.community).name) ? ` · ${str(obj(p.community).name)}` : ""}
                  </Text>
                  <Pressable
                    accessibilityRole="link"
                    hitSlop={{ top: 8, bottom: 8 }}
                    onPress={() => router.push(postHref(str(p.id)) as Href)}
                  >
                    <Text face="display" weight={700} size={16} lineHeight={21}>
                      {str(p.title) || str(p.body_preview)}
                    </Text>
                  </Pressable>
                  {str(p.title) && str(p.body_preview) ? (
                    <Text size={14.5} lineHeight={22} numberOfLines={3}>
                      {str(p.body_preview)}
                    </Text>
                  ) : null}
                  {shared.available === true && obj(shared.card).id ? (
                    <ProductCard names={names} p={obj(shared.card)} size="post" />
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null,
      )}
    </View>
  );
}
