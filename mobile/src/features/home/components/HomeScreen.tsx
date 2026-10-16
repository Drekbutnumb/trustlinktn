import { router, useIsFocused, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";

import {
  Button,
  FadeIn,
  Header,
  hitSlopFor,
  Icon,
  Screen,
  Skeleton,
  tap,
  Text,
  useReveal,
} from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { TicketSheet, type TicketPreset } from "@/features/settings";
import { TitleActions, useRefocus } from "@/features/shell";
import { useCounters, useMe } from "@/lib/api";
import { webOrigin } from "@/lib/config";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { disputeHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  communitiesTarget,
  feedRows,
  filterCards,
  NO_FILTER,
  proofPath,
  shareDisputeHref,
  type FeedFilter,
  type FeedRow,
  type HomePart,
} from "../data";
import { useCardWords } from "../lookups";
import { useFeed } from "../useFeed";
import { cardOf } from "../web/adapters";
import { getWhy, setNotInterested } from "../web/api";
import { FollowedStoresProvider, useFollowedStores } from "../web/components/FollowedStores";
import { DISPUTE_REPORT } from "../web/litiges-data";
import type { FeedCard as Card, FeedTab, PlatformFilter } from "../web/types";
import { AVous } from "./AVous";
import { FeedCard, type CardActions } from "./FeedCard";
import { FeedHeader, openClaim } from "./FeedHeader";
import { Hub } from "./Hub";
import { Agenda, FooterLinks, MineTiles, StoreNews, WeekStats } from "./Side";
import { ViewSwitch } from "./ViewSwitch";

/** The words a link into the home may carry (the website's `?feed=community`...). */
type HomeParams = {
  feed?: string;
  community?: string;
  subject?: string;
  compose?: string;
  share_dispute?: string;
  share?: string;
};

/**
 * "Accueil" on the phone (drawing home-desktop, the Litiges view in one column): the hub's box, what is due ("À vous", the week's deadlines, "MES LITIGES"), the
 * followed stores, then the public disputes (tabs, platforms, the reading guide's filter) grouped
 * by day, with pull to refresh, the next page on reaching the end and "N nouveaux litiges" while
 * the screen is shown; the platform's week and the footer close the list. The title row holds the
 * assistant, then the bell (its list of notifications), or for a guest the preferences globe and
 * "Se connecter". A guest sees the same page without her own parts. What is due comes back fresh
 * each time the tab is chosen again (tabs stay mounted). The stores the reader follows are one
 * list for the whole screen (the cards' "Suivre la boutique" and the verified stores).
 *
 * Links in: `/home?feed=community` (and the composer's openers) opens the Communautés tab with the
 * same words. The guide "Premiers pas" lights two parts here (`useGuideAnchor`): the public
 * disputes' head ("feed") and "Lire un litige", the three states ("states"); the list scrolls to
 * them when the guide shows them. (The welcome card and the home tour became the guide.)
 */
export function HomeScreen() {
  return (
    <FollowedStoresProvider>
      <Home />
    </FollowedStoresProvider>
  );
}

function Home() {
  const t = useTranslations("home");
  const tGuest = useTranslations("shell.guest");
  const why = useTranslations("home.why");
  const cardWords = useTranslations("home.card");
  const theme = useTheme();
  const words = useCardWords();
  const { isSignedIn, loading: meLoading } = useMe();
  const { reload: reloadCounters } = useCounters();
  const followed = useFollowedStores();
  const focused = useIsFocused();
  const params = useLocalSearchParams<HomeParams>();
  const listRef = useRef<FlatList<FeedRow>>(null);

  // signed in, the feed opens on "Pour vous" until she picks a tab (a guest has no "Pour vous")
  const [picked, setPicked] = useState<FeedTab | null>(null);
  const tab: FeedTab =
    picked && (isSignedIn || picked !== "for_you") ? picked : isSignedIn ? "for_you" : "latest";
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const [filter, setFilter] = useState<FeedFilter>(NO_FILTER);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [report, setReport] = useState<(TicketPreset & { targetUrl?: string }) | null>(null);

  const feed = useFeed(tab, platform, focused);
  // the first cards fade in as they replace the skeletons (the motion language)
  const fresh = useReveal(feed.status !== "loading");
  const cards = useMemo(
    () => feed.items.map((c) => cardOf(c, words, proofPath)),
    [feed.items, words],
  );
  const rows = useMemo(() => feedRows(filterCards(cards, filter), now), [cards, filter, now]);

  /* ---- links in: the communities view lives in its own tab on the phone ---- */
  const toCommunities = communitiesTarget({ pathname: ROUTES.home, params });
  useEffect(() => {
    if (!toCommunities) return;
    router.setParams({
      feed: undefined,
      community: undefined,
      subject: undefined,
      compose: undefined,
      share_dispute: undefined,
      share: undefined,
    });
    router.replace(toCommunities as Href);
  }, [toCommunities]);

  /* ---- the parts of the screen the list scrolls to ("N nouveaux litiges", the guide) ---- */
  // their views, measured when the screen scrolls to one (a part's place moves when a card above
  // it appears or goes)
  const headerRef = useRef<View>(null);
  const partViews = useRef<Partial<Record<HomePart, View | null>>>({});
  const reducedMotion = theme.reducedMotion;
  const scrollToPart = useCallback(
    (part: HomePart, above = 12) => {
      const view = partViews.current[part];
      const header = headerRef.current;
      if (!view || !header) return;
      view.measureLayout(
        header,
        (_x, y, _w, h) => {
          if (h === 0) return;
          listRef.current?.scrollToOffset({
            offset: Math.max(0, y - above),
            animated: !reducedMotion,
          });
        },
        () => undefined,
      );
    },
    [reducedMotion],
  );

  // the guide "Premiers pas": its two parts here, brought into view when it shows them
  const revealFeed = useCallback(() => scrollToPart("feed", 28), [scrollToPart]);
  const feedAnchor = useGuideAnchor("feed", { reveal: revealFeed });
  const feedRef = feedAnchor.ref;
  const feedPartRef = useCallback(
    (view: View | null) => {
      partViews.current.feed = view;
      feedRef(view);
    },
    [feedRef],
  );

  /* ---- what the reader can do on a card ---- */
  const actions: CardActions = useMemo(
    () => ({
      follow: followed.follow,
      notInterested: isSignedIn ? setNotInterested : null,
      why: async (caseNumber) => {
        const reasons = await getWhy(caseNumber);
        return reasons.map((r) => why(r.code as never)).join(" · ");
      },
      sameProblem: () => openClaim("store"),
      outcome: words.outcome,
      // "Dans une communauté": the Communautés tab's composer opens with this dispute
      shareTo: isSignedIn ? shareDisputeHref : null,
      // "Signaler": a public dispute is named by its public page (no claim id is ever public)
      report: isSignedIn
        ? (c: Card) =>
            setReport({
              subject: DISPUTE_REPORT.subject,
              targetType: DISPUTE_REPORT.targetType,
              targetUrl: `${webOrigin()}${disputeHref(c.caseNumber)}`,
              targetLabel: cardWords("reportLabel", { case: c.caseNumber }),
            })
        : null,
    }),
    [isSignedIn, why, words, followed.follow, cardWords],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setNow(new Date());
    setRefreshKey((k) => k + 1);
    await Promise.all([feed.refresh(), reloadCounters().catch(() => null)]);
    setRefreshing(false);
  }, [feed, reloadCounters]);

  /** "N nouveaux litiges": the first page again, then the feed's head in view. */
  const seeNew = useCallback(async () => {
    tap();
    setNow(new Date());
    await feed.refresh();
    scrollToPart("feed");
  }, [feed, scrollToPart]);

  // Back on the tab (a reply sent, a message read elsewhere): "À vous", the agenda, "MES LITIGES",
  // the stores' news and the counters load again; the feed keeps its place.
  useRefocus(() => {
    setNow(new Date());
    setRefreshKey((k) => k + 1);
    void reloadCounters().catch(() => null);
  });

  const header = (
    <View ref={headerRef} style={{ gap: 12, paddingBottom: 10 }}>
      {/* the title row scrolls with the list (as on every tab), so the rows under it can reach
          the screen's edges */}
      <View style={{ gap: 10 }}>
        <Header
          title={t("title")}
          titleLines={0}
          end={
            <TitleActions id="home">
              {isSignedIn || meLoading ? null : (
                <Button
                  testID="home-sign-in"
                  label={tGuest("signIn")}
                  size="sm"
                  variant="outline"
                  onPress={() => router.push(ROUTES.signIn as Href)}
                />
              )}
            </TitleActions>
          }
        />
        <ViewSwitch value="disputes" />
      </View>
      <Hub />
      <AVous refreshKey={refreshKey} />
      <Agenda refreshKey={refreshKey} />
      <MineTiles refreshKey={refreshKey} />
      <StoreNews refreshKey={refreshKey} />
      <View
        testID="home-part-feed"
        ref={feedPartRef}
        onLayout={feedAnchor.onLayout}
        collapsable={false}
      >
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
          revealStates={revealFeed}
        />
      </View>
      {feed.newCount > 0 ? <NewPill n={feed.newCount} onPress={() => void seeNew()} /> : null}
    </View>
  );

  const empty =
    feed.status === "loading" ? (
      <View accessibilityLabel={t("feed.loading")} style={{ gap: 14 }} testID="feed-loading">
        {[0, 1].map((i) => (
          <CardSkeleton key={i} />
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
      scroll={false}
      contentStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 }}
      testID="home-screen"
    >
      <FlatList<FeedRow>
        ref={listRef}
        testID="disputes-feed"
        style={{ flex: 1 }}
        // the gutter inside the list: rows that scroll sideways reach the screen's edges
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        data={feed.status === "ready" ? rows : []}
        keyExtractor={(row) => row.key}
        renderItem={({ item }) => (
          <FadeIn active={fresh}>
            {item.type === "day" ? (
              <DayRow day={item.day} count={item.count} />
            ) : (
              <View style={{ paddingBottom: 14 }}>
                <FeedCard
                  card={item.card}
                  now={now}
                  actions={actions}
                  followed={
                    item.card.target.profileId
                      ? followed.ids.has(item.card.target.profileId)
                      : false
                  }
                />
              </View>
            )}
          </FadeIn>
        )}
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
      <TicketSheet
        open={report !== null}
        onClose={() => setReport(null)}
        preset={report ?? undefined}
      />
    </Screen>
  );
}

/** "3 nouveaux litiges" (drawing `hasNewPill`): a tap shows them. */
function NewPill({ n, onPress }: { n: number; onPress: () => void }) {
  const t = useTranslations("home.feed");
  const theme = useTheme();
  return (
    <View style={{ alignItems: "center" }} accessibilityLiveRegion="polite">
      <Pressable
        testID="feed-new"
        accessibilityRole="button"
        onPress={onPress}
        hitSlop={hitSlopFor(40)}
        style={({ pressed }) => ({
          minHeight: 40,
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          paddingHorizontal: 14,
          borderRadius: theme.radii.pill,
          borderWidth: 1,
          borderColor: theme.colors.lineHi,
          backgroundColor: pressed ? theme.colors.panel2 : theme.colors.paper,
          boxShadow: theme.shadows.md,
        })}
      >
        <View style={{ transform: [{ rotate: "-90deg" }] }}>
          <Icon name="arrowRight" size={14} tone="redText" strokeWidth={2.6} />
        </View>
        <Text size={13} weight={700}>
          {t("newer", { n })}
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * A public dispute's card while the feed loads: its shape (the case strip, the store with its
 * avatar, the story's lines, the evidence), pulsing unless the reader asked for less motion.
 */
function CardSkeleton() {
  const theme = useTheme();
  return (
    <View
      style={{
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderStartWidth: 3,
        backgroundColor: theme.colors.panel,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 14,
          paddingVertical: 11,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.line2,
          backgroundColor: theme.colors.strip,
        }}
      >
        <Skeleton width={110} height={11} />
        <View style={{ flex: 1 }} />
        <Skeleton width={54} height={18} radius={theme.radii.xs} />
      </View>
      <View style={{ padding: 14, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Skeleton width={44} height={44} radius={theme.radii.tile} />
          <View style={{ flex: 1, gap: 7 }}>
            <Skeleton width="55%" height={14} />
            <Skeleton width="35%" height={11} />
          </View>
        </View>
        <Skeleton width="90%" height={13} />
        <Skeleton width="70%" height={13} />
        <Skeleton height={96} radius={theme.radii.md} />
      </View>
    </View>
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
        paddingTop: 4,
        paddingBottom: 10,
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
