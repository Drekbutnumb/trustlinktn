/**
 * The search box's answers while typing (the website's SearchPanel, drawing home-desktop): COMPRIS
 * (what the words become: a price, a size…), PRODUITS and BOUTIQUES; with nothing typed yet, VOS
 * RECHERCHES (the saved ones). The answers while typing are never logged for the stores' demand
 * (`typeahead`). "Chercher" on the keyboard shows everything.
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { ProductPhoto } from "@/components/brand";
import { Icon, Label, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { getSavedSearches, search, type ListQuery, type SavedSearch, type SearchOut } from "../api";
import { TYPEAHEAD } from "../data";
import { chipsOf } from "../web/rules";
import type { Labels } from "../web/components/labels";
import { LevelDot, StoreMark } from "./StoreLine";

export function SearchPanel({
  q,
  query,
  signedIn,
  labels,
  onPick,
  onOpen,
  onLeave,
}: {
  q: string;
  query: ListQuery;
  signedIn: boolean;
  labels: Labels;
  /** A saved search: its words go into the box and run. */
  onPick: (words: string) => void;
  onOpen: (productId: string) => void;
  /** Leaving the Marché for a store's page (the box lets go of the keyboard). */
  onLeave: () => void;
}) {
  const t = useTranslations("market.panel");
  const tm = useTranslations("market");
  const locale = useLocale();
  const theme = useTheme();
  const words = q.trim();
  const [out, setOut] = useState<{ for: string; data: SearchOut } | null>(null);
  const [saved, setSaved] = useState<SavedSearch[] | null>(null);

  useEffect(() => {
    if (words.length < TYPEAHEAD.minChars) return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      search(words, { ...query, limit: TYPEAHEAD.products, cursor: null }, c.signal, true).then(
        (data) => setOut({ for: words, data }),
        () => undefined,
      );
    }, TYPEAHEAD.debounceMs);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [words, query]);

  useEffect(() => {
    if (!signedIn) return;
    const c = new AbortController();
    getSavedSearches(c.signal).then(
      (r) => setSaved(r.items),
      () => setSaved([]),
    );
    return () => c.abort();
  }, [signedIn]);

  const idle = words.length < TYPEAHEAD.minChars;
  const data = !idle && out?.for === words ? out.data : null;
  const chips = data ? chipsOf(data.understood) : [];
  const products = data?.products.items ?? [];
  const stores = (data?.stores ?? []).filter((s) => s.slug);
  const savedRows = idle && signedIn ? (saved ?? []).slice(0, TYPEAHEAD.savedShown) : [];

  const row = (pressed: boolean) => ({
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
  });

  return (
    <View
      testID="search-panel"
      accessibilityLabel={tm("searchAria")}
      style={{
        overflow: "hidden",
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        borderRadius: theme.radii.lg,
        backgroundColor: theme.colors.paper,
      }}
    >
      {chips.length ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line2,
          }}
        >
          <Label tone="redText">{t("understood")}</Label>
          {chips.map((c) => (
            <View
              key={`${c.kind}-${c.value}`}
              style={{
                height: 24,
                justifyContent: "center",
                paddingHorizontal: 9,
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderRadius: theme.radii.pill,
              }}
            >
              <Text size={12} weight={600}>
                {c.kind === "hashtag"
                  ? `#${c.value}`
                  : tm(`chips.${c.kind}`, {
                      value: c.kind === "category" ? labels.category(c.value) : c.value,
                    })}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {savedRows.length ? (
        <View>
          <Label style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4 }}>
            {t("searches")}
          </Label>
          {savedRows.map((s) => (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              onPress={() => onPick(s.query.q ?? s.name ?? "")}
              style={({ pressed }) => row(pressed)}
            >
              <View
                style={{
                  width: 32,
                  height: 32,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor: theme.colors.line2,
                  borderRadius: theme.radii.md,
                  backgroundColor: theme.colors.input,
                }}
              >
                <Icon name="bell" size={15} tone="redText" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text face="mono" size={13} weight={600} numberOfLines={1}>
                  {s.name ?? s.query.q}
                </Text>
                <Text size={12} tone="muted">
                  {s.alert_new ? t("savedAlert") : t("saved")}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      {products.length ? (
        <View>
          <Label style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4 }}>
            {t("products", { n: products.length })}
          </Label>
          {products.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={p.name}
              onPress={() => onOpen(p.id)}
              style={({ pressed }) => row(pressed)}
            >
              <ProductPhoto
                url={p.photos[0]?.thumb_url ?? p.photos[0]?.url}
                seed={p.id + 0}
                category={p.category_code}
                style={{ width: 40, height: 40, borderRadius: theme.radii.sm }}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text size={13.5} weight={700} numberOfLines={1}>
                  {p.name}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <LevelDot tier={p.store.tier} />
                  <Text size={12} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {p.store.name}
                  </Text>
                </View>
              </View>
              <Text face="mono" size={13} weight={700}>
                {formatDinars(p.promo_price ?? p.price, locale)} {tm("dt")}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {stores.length ? (
        <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.line2 }}>
          <Label style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4 }}>
            {t("stores")}
          </Label>
          {stores.map((s) => (
            <Pressable
              key={s.profile_id}
              accessibilityRole="link"
              onPress={() => {
                onLeave();
                router.push(storeHref(s.slug as string) as Href);
              }}
              style={({ pressed }) => row(pressed)}
            >
              <StoreMark name={s.name} size={32} square />
              <Text size={13.5} weight={700} numberOfLines={1} style={{ flex: 1 }}>
                {s.name}
              </Text>
              <Icon name="chevronRight" size={14} tone="faint" />
            </Pressable>
          ))}
        </View>
      ) : null}
      {data && !products.length && !stores.length ? (
        <Text size={13} tone="muted" style={{ paddingHorizontal: 12, paddingVertical: 12 }}>
          {t("empty")}
        </Text>
      ) : null}
      <Text
        size={11.5}
        tone="muted"
        style={{
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
        }}
      >
        {t("hint")}
      </Text>
    </View>
  );
}
