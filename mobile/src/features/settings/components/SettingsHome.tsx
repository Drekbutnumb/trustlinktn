/**
 * "Paramètres" on the phone (website: SettingsScreen; drawing settings-desktop): the account card,
 * a search that looks in every section, and the numbered list of sections (the website's list on
 * the left) with what is left to do, the lock and the open tickets. One section opens as its own
 * screen (`/settings/<key>`). Everything saves by itself.
 */
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { Card, Divider, Icon, Input, Screen, Text } from "@/components/ui";
import { useMe } from "@/lib/api";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { protectionOf, todoCount } from "../logic";
import { getSettings, mySanctions, myTickets } from "../web/api";
import { SEARCH_LINES, sectionsFor, type SectionKey } from "../web/data";
import { protectionCount, search } from "../web/rules";
import { IdentityCard } from "./IdentityCard";
import { RefreshVersion, SignedOut, TopBar, useLoad } from "./parts";

export function SettingsHome() {
  const { isSignedIn, loading } = useMe();
  const t = useTranslations("settings");
  if (isSignedIn) return <Home />;
  return (
    <Screen>
      <TopBar title={t("title")} />
      <SignedOut loading={loading} />
    </Screen>
  );
}

function Home() {
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    setRefreshing(true);
    setVersion((n) => n + 1);
    setTimeout(() => setRefreshing(false), 700);
  };
  return (
    <RefreshVersion.Provider value={version}>
      <HomeBody refreshing={refreshing} onRefresh={refresh} />
    </RefreshVersion.Provider>
  );
}

/** "réglages d'un acheteur" as the screen's subtitle: its first letter in capitals. */
function capitalized(words: string): string {
  return words ? words.charAt(0).toLocaleUpperCase() + words.slice(1) : words;
}

function HomeBody({ refreshing, onRefresh }: { refreshing: boolean; onRefresh: () => void }) {
  const t = useTranslations("settings");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  const audience = isStore ? "store" : "buyer";
  const sections = useMemo(() => sectionsFor(audience), [audience]);
  const settings = useLoad(getSettings);
  const tickets = useLoad(myTickets);
  // "1 en cours" next to "Restrictions et recours" while a restriction is in force
  const sanctions = useLoad(mySanctions);
  const th = useTranslations("settings.hints2");
  const [q, setQ] = useState("");

  const lines = useMemo(
    () =>
      sections.flatMap((s) =>
        (SEARCH_LINES[audience][s.key] ?? []).map((k) => ({
          section: s.key,
          key: k,
          text: `${t(`lines.${s.key}.${k}`)} ${t(`sections.${s.key}.title`)}`,
        })),
      ),
    [t, sections, audience],
  );
  const found = search(q, lines).slice(0, 8);

  const p = protectionOf(settings.data);
  const todo = todoCount(p);
  const openTickets = (tickets.data?.items ?? []).filter((x) => x.status !== "handled").length;
  const limited = (sanctions.data ?? []).filter((x) => x.active).length;
  const hints: Partial<Record<SectionKey, { text: string; warn?: boolean }>> = {
    ...(todo ? { account: { text: t("hints.todo", { n: todo }), warn: true } } : {}),
    ...(p ? { security: { text: t("card.score", { n: protectionCount(p) }) } } : {}),
    ...(openTickets ? { tickets: { text: t("hints.tickets", { n: openTickets }) } } : {}),
    ...(limited ? { restrictions: { text: th("restrictions", { n: limited }), warn: true } } : {}),
  };
  const go = (key: SectionKey) => router.push(`/settings/${key}` as Href);

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} testID="settings">
      <TopBar title={t("title")} sub={capitalized(t(isStore ? "kindStore" : "kindBuyer"))} />
      <IdentityCard s={settings.data} isStore={isStore} />

      <Input
        value={q}
        onChangeText={setQ}
        placeholder={t("searchPh")}
        accessibilityLabel={t("searchPh")}
        returnKeyType="search"
        autoCorrect={false}
        testID="settings-search"
      />

      {q.trim() ? (
        <Card padded={false}>
          {found.length === 0 ? (
            <View style={{ padding: 14 }}>
              <Text tone="muted" size={14}>
                {t("searchNone")}
              </Text>
            </View>
          ) : (
            found.map((f, i) => (
              <View key={`${f.section}-${f.key}`}>
                {i > 0 ? <Divider /> : null}
                <Pressable
                  accessibilityRole="link"
                  onPress={() => {
                    setQ("");
                    go(f.section);
                  }}
                  style={({ pressed }) => ({
                    minHeight: 52,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    gap: 2,
                    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  })}
                >
                  <Text weight={700} size={14.5}>
                    {t(`lines.${f.section}.${f.key}`)}
                  </Text>
                  <Text size={12.5} tone="muted">
                    {t(`sections.${f.section}.title`)}
                  </Text>
                </Pressable>
              </View>
            ))
          )}
        </Card>
      ) : (
        <Card padded={false}>
          {sections.map((s, i) => {
            const hint = hints[s.key];
            return (
              <View key={s.key}>
                {i > 0 ? <Divider inset={58} /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint={t(`sections.${s.key}.sub`)}
                  onPress={() => go(s.key)}
                  testID={`settings-nav-${s.key}`}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    minHeight: 60,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  })}
                >
                  <Text face="mono" size={11} weight={600} tone="faint" style={{ width: 20 }}>
                    {String(i + 1).padStart(2, "0")}
                  </Text>
                  <Icon name={s.icon} size={18} tone="muted" />
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text weight={700} size={15}>
                      {t(`sections.${s.key}.title`)}
                    </Text>
                    <Text size={12.5} tone="muted" numberOfLines={1}>
                      {t(`sections.${s.key}.sub`)}
                    </Text>
                  </View>
                  {hint ? (
                    <Text size={12} weight={700} tone={hint.warn ? "redText" : "faint"}>
                      {hint.text}
                    </Text>
                  ) : null}
                  <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
                    <Icon name="chevronRight" size={15} tone="faint" />
                  </View>
                </Pressable>
              </View>
            );
          })}
        </Card>
      )}

      <Text size={12.5} tone="faint" align="center">
        {t("autosave")}
      </Text>
    </Screen>
  );
}
