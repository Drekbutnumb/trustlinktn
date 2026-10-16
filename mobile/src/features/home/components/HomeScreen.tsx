import { router, type Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";

import { Button, Screen, Segmented, Skeleton, Text } from "@/components/ui";
import { useCounters, useMe } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  feedRows,
  filterCards,
  NO_FILTER,
  proofPath,
  type FeedFilter,
  type FeedRow,
} from "../data";
import { useCardWords } from "../lookups";
import { useFeed } from "../useFeed";
import { cardOf } from "../web/adapters";
import { followStore, getWhy, setNotInterested } from "../web/api";
import type { FeedTab, PlatformFilter } from "../web/types";
import { AVous } from "./AVous";
import { Bell } from "./Bell";
import { FeedCard, type CardActions } from "./FeedCard";
import { FeedHeader, openClaim } from "./FeedHeader";
import { Hub } from "./Hub";
import { Agenda, FirstVisit, FooterLinks, MineTiles, StoreNews, WeekStats } from "./Side";

/**
 * "Accueil" on the phone (drawing home-desktop, the Litiges view in one column): the hub's box,
 * what is due ("À vous", the week's deadlines, "MES LITIGES"), the followed stores, then the public
 * disputes (tabs, platforms, the reading guide's filter) grouped by day, with pull to refresh and
 * the next page on reaching the end; the platform's week and the footer close the list. The bell
 * in the title row opens the notifications. A guest sees the same page without her own parts.
 */
export function HomeScreen() {
  const t = useTranslations("home");
  const tGuest = useTranslations("shell.guest");
  const why = useTranslations("home.why");
  const theme = useTheme();
  const words = useCardWords();
  const { isSignedIn, loading: meLoading } = useMe();
  const { reload: reloadCounters } = useCounters();

  // signed in, the feed opens on "Pour vous" until she picks a tab (a guest has no "Pour vous")
  const [picked, setPicked] = useState<FeedTab | null>(null);
  const tab: FeedTab =
    picked && (isSignedIn || picked !== "for_you") ? picked : isSignedIn ? "for_you" : "latest";
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const [filter, setFilter] = useState<FeedFilter>(NO_FILTER);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const feed = useFeed(tab, platform);
  const cards = useMemo(
    () => feed.items.map((c) => cardOf(c, words, proofPath)),
    [feed.items, words],
  );
  const rows = useMemo(() => feedRows(filterCards(cards, filter), now), [cards, filter, now]);

  const actions: CardActions = useMemo(
    () => ({
      follow: isSignedIn ? followStore : null,
      notInterested: isSignedIn ? setNotInterested : null,
      why: async (caseNumber) => {
        const reasons = await getWhy(caseNumber);
        return reasons.map((r) => why(r.code as never)).join(" · ");
      },
      sameProblem: () => openClaim("store"),
      outcome: words.outcome,
    }),
    [isSignedIn, why, words],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setNow(new Date());
    setRefreshKey((k) => k + 1);
    await Promise.all([feed.refresh(), reloadCounters().catch(() => null)]);
    setRefreshing(false);
  }, [feed, reloadCounters]);

  const header = (
    <View style={{ gap: 16, paddingBottom: 14 }}>
      <ViewSwitch />
      <FirstVisit />
      <Hub />
      <AVous refreshKey={refreshKey} />
      <Agenda refreshKey={refreshKey} />
      <MineTiles refreshKey={refreshKey} />
      <StoreNews refreshKey={refreshKey} />
      <FeedHeader
        tab={tab}
        onTab={setPicked}
        platform={platform}
        onPlatform={setPlatform}
        loading={feed.status === "loading"}
        count={cards.length}
        cards={cards}
        filter={filter}
        onFilter={setFilter}
      />
    </View>
  );

  const empty =
    feed.status === "loading" ? (
      <View accessibilityLabel={t("feed.loading")} style={{ gap: 14 }}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={260} radius={theme.radii.xl} />
        ))}
      </View>
    ) : feed.status === "error" ? (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
        <Text size={14} tone="muted" style={{ flex: 1 }}>
          {t("feed.error")}
        </Text>
        <Button label={t("feed.retry")} variant="secondary" size="sm" onPress={feed.retry} />
      </View>
    ) : (
      <Text size={14} tone="muted" style={{ paddingVertical: 12 }}>
        {t("feed.empty")}
      </Text>
    );

  const footer = (
    <View style={{ gap: 22, paddingTop: 18 }}>
      {feed.more ? <ActivityIndicator color={theme.colors.red} /> : null}
      <WeekStats refreshKey={refreshKey} />
      <FooterLinks />
    </View>
  );

  return (
    <Screen
      title={t("title")}
      scroll={false}
      contentStyle={{ paddingBottom: 0, gap: 6 }}
      testID="home-screen"
      titleEnd={
        isSignedIn ? (
          <Bell />
        ) : meLoading ? null : (
          <Button
            testID="home-sign-in"
            label={tGuest("signIn")}
            size="sm"
            variant="outline"
            onPress={() => router.push(ROUTES.signIn as Href)}
          />
        )
      }
    >
      <FlatList<FeedRow>
        testID="disputes-feed"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        data={feed.status === "ready" ? rows : []}
        keyExtractor={(row) => row.key}
        renderItem={({ item }) =>
          item.type === "day" ? (
            <DayRow day={item.day} count={item.count} />
          ) : (
            <View style={{ paddingBottom: 14 }}>
              <FeedCard card={item.card} now={now} actions={actions} />
            </View>
          )
        }
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        onEndReached={() => void feed.loadMore()}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
      />
    </Screen>
  );
}

/** A day of the feed: AUJOURD'HUI, HIER, CETTE SEMAINE or a date, its count and a rule. */
function DayRow({ day, count }: { day: string; count: number }) {
  const t = useTranslations("home.feed");
  const format = useFormatter();
  const theme = useTheme();
  const label = day.startsWith("date:")
    ? format
        .dateTime(new Date(`${day.slice(5)}T12:00:00Z`), {
          weekday: "long",
          day: "numeric",
          month: "long",
        })
        .toUpperCase()
    : t(`day.${day as "today" | "yesterday" | "week"}`);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        paddingTop: 6,
        paddingBottom: 12,
      }}
    >
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          borderWidth: 1,
          borderColor: theme.colors.lineHi,
        }}
      />
      <Text caps size={11} weight={600} tone="text" accessibilityRole="header">
        {label}
      </Text>
      <Text face="mono" size={11.5} tone="faint">
        {t("count", { n: count })}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line2 }} />
    </View>
  );
}

/** Litiges / Communautés / Marché: the other two are their own screens on the phone. */
function ViewSwitch() {
  const t = useTranslations("home");
  return (
    <View accessibilityLabel={t("viewsAria")}>
      <Segmented
        testID="home-views"
        options={(["disputes", "communities", "market"] as const).map((v) => ({
          id: v,
          label: t(`views.${v}`),
        }))}
        value="disputes"
        onChange={(v) => {
          if (v === "communities") router.push("/(tabs)/communities" as Href);
          else if (v === "market") router.push(ROUTES.market as Href);
        }}
      />
    </View>
  );
}
