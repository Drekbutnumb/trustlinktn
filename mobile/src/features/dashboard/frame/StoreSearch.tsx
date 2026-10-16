import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Icon, Input, Label, Sheet, Text } from "@/components/ui";
import { api, unwrap, type components } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { productEditorHref, storeOrderHref } from "../logic";

type Found = components["schemas"]["StoreSearchOut"];

/**
 * "Chercher dans ma boutique" (the website's frame search, Ctrl K): on the phone a sheet with the
 * field focused; an order by its reference, a product by its name or a hashtag (2 letters at least).
 */
export function StoreSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("shell.dashboard");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; out: Found } | null>(null);
  const asked = q.trim();

  useEffect(() => {
    if (asked.length < 2) return;
    const c = new AbortController();
    const id = setTimeout(() => {
      unwrap(
        api.GET("/api/v1/me/store/search", { params: { query: { q: asked } }, signal: c.signal }),
      ).then(
        (out) => setFound({ q: asked, out }),
        () => undefined,
      );
    }, 200);
    return () => {
      clearTimeout(id);
      c.abort();
    };
  }, [asked]);

  const shown = asked.length >= 2 && found ? found.out : null;
  const empty = shown && shown.orders.length + shown.products.length === 0;
  const go = (href: string) => {
    onClose();
    router.push(href as Href);
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("searchAria")} testID="dashboard-search">
      <Input
        value={q}
        onChangeText={setQ}
        placeholder={t("searchPh")}
        accessibilityLabel={t("searchAria")}
        autoFocus
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        testID="dashboard-search-input"
      />
      {empty ? (
        <Text tone="muted" size={14}>
          {t("searchNone")}
        </Text>
      ) : null}
      {shown && shown.orders.length ? (
        <View style={{ gap: 4 }}>
          <Label>{t("foundOrders")}</Label>
          {shown.orders.map((o) => (
            <Row
              key={o.id}
              icon="orders"
              mono={o.reference}
              text={o.first_product_name ?? ""}
              onPress={() => go(storeOrderHref(o.id))}
            />
          ))}
        </View>
      ) : null}
      {shown && shown.products.length ? (
        <View style={{ gap: 4 }}>
          <Label>{t("foundProducts")}</Label>
          {shown.products.map((p) => (
            <Row key={p.id} icon="tag" text={p.name} onPress={() => go(productEditorHref(p.id))} />
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}

function Row({
  icon,
  mono,
  text,
  onPress,
}: {
  icon: "orders" | "tag";
  mono?: string;
  text: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 46,
        paddingHorizontal: 10,
        borderRadius: t.radii.md,
        backgroundColor: pressed ? t.colors.panel2 : "transparent",
      })}
    >
      <Icon name={icon} size={16} tone="muted" />
      {mono ? (
        <Text face="mono" size={14}>
          {mono}
        </Text>
      ) : null}
      <Text size={14} tone={mono ? "muted" : "text"} numberOfLines={1} style={{ flex: 1 }}>
        {text}
      </Text>
      <Icon name="chevronRight" size={15} tone="faint" />
    </Pressable>
  );
}
