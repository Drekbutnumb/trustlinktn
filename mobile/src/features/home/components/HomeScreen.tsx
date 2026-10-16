import { router, useIsFocused, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";

import { Button, Header, Icon, Screen, Skeleton, tap, Text } from "@/components/ui";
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
  TOUR_PART,
  tourSteps,
  type FeedFilter,
  type FeedRow,
  type HomePart,
} from "../data";
import { useCardWords } from "../lookups";
import { useFeed } from "../useFeed";
import { cardOf } from "../web/adapters";
import { getToursSeen, getWhy, markTourSeen, setNotInterested } from "../web/api";
import { FollowedStoresProvider, useFollowedStores } from "../web/components/FollowedStores";
import {
  DISPUTE_REPORT,
  HOME_TOUR_KEY,
  TOUR_PARAM,
  TOUR_SETTLE_MS,
  type HomeTourStep,
} from "../web/litiges-data";
import type { FeedCard as Card, FeedTab, PlatformFilter } from "../web/types";
import { AVous } from "./AVous";
import { FeedCard, type CardActions } from "./FeedCard";
import { FeedHeader, openClaim } from "./FeedHeader";
import { Hub } from "./Hub";
import { useLoad } from "./parts";
import { Agenda, FooterLinks, MineTiles, StoreNews, WeekStats } from "./Side";
import { ViewSwitch } from "./ViewSwitch";
import { HomeTour, TourPart, Welcome } from "./Welcome";

type TourKey = HomeTourStep["key"];

/** The words a link into the home may carry (the website's `?feed=community`, `?tour=home`...). */
type HomeParams = {
  tour?: string;
  feed?: string;
  community?: string;
  subject?: string;
  compose?: string;
  share_dispute?: string;
  share?: string;
};

/**
 * "Accueil" on the phone (drawing home-desktop, the Litiges view in one column): the welcome card
 * (a first visit), the hub's box, what is due ("À vous", the week's deadlines, "MES LITIGES"), the
 * followed stores, then the public disputes (tabs, platforms, the reading guide's filter) grouped
 * by day, with pull to refresh, the next page on reaching the end and "N nouveaux litiges" while
 * the screen is shown; the platform's week and the footer close the list. The title row holds the
 * assistant, then the bell (its list of notifications), or for a guest the preferences globe and
 * "Se connecter". A guest sees the same page without her own parts. What is due comes back fresh
 * each time the tab is chosen again (tabs stay mounted). The stores the reader follows are one
 * list for the whole screen (the cards' "Suivre la boutique" and the verified stores).
 *
 * Links in: `/home?tour=home` starts the guided tour (the profile's replay); `/home?feed=community`
 * (and the composer's openers) opens the Communautés tab with the same words.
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

  /* ---- the parts of the screen a tour step or a welcome tile points at ---- */
  // their heights (a part with none is not on screen); their views, measured when the screen
  // scrolls to one (a part's place moves when a card above it appears or goes)
  const [sizes, setSizes] = useState<Partial<Record<HomePart, number>>>({});
  const onPartSize = useCallback((part: HomePart, h: number) => {
    setSizes((prev) => (prev[part] === h ? prev : { ...prev, [part]: h }));
  }, []);
  const headerRef = useRef<View>(null);
  const partViews = useRef<Partial<Record<HomePart, View | null>>>({});
  const registerPart = useCallback((part: HomePart, view: View | null) => {
    partViews.current[part] = view;
  }, []);
  const reducedMotion = theme.reducedMotion;
  const scrollToPart = useCallback(
    (part: HomePart) => {
      const view = partViews.current[part];
      const header = headerRef.current;
      if (!view || !header) return;
      view.measureLayout(
        header,
        (_x, y, _w, h) => {
          if (h === 0) return;
          listRef.current?.scrollToOffset({
            offset: Math.max(0, y - 12),
            animated: !reducedMotion,
          });
        },
        () => undefined,
      );
    },
    [reducedMotion],
  );

  /* ---- BIENVENUE and the guided tour (key "home") ---- */
  const seen = useLoad(getToursSeen, isSignedIn);
  const [closed, setClosed] = useState(false);
  const [touring, setTouring] = useState(false);
  const [tourList, setTourList] = useState<TourKey[] | null>(null);
  const [tourAt, setTourAt] = useState(0);
  const showWelcome = isSignedIn && seen !== null && !seen.includes(HOME_TOUR_KEY) && !closed;

  const startTour = useCallback(() => {
    tap();
    setTourList(null);
    setTourAt(0);
    setTouring(true);
  }, []);
  const endTour = useCallback(() => {
    setClosed(true);
    setTouring(false);
    setTourList(null);
    void markTourSeen(HOME_TOUR_KEY).catch(() => undefined);
  }, []);

  // `/home?tour=home` (the profile's "Relancer la visite"): the tour starts at once, and the word
  // leaves the address (the tab stays mounted: a later replay asks again)
  const wantTour = params[TOUR_PARAM] === HOME_TOUR_KEY && isSignedIn;
  const [tourAsked, setTourAsked] = useState(false);
  if (wantTour !== tourAsked) {
    setTourAsked(wantTour);
    if (wantTour) {
      setTourList(null);
      setTourAt(0);
      setTouring(true);
    }
  }
  useEffect(() => {
    if (wantTour) router.setParams({ [TOUR_PARAM]: undefined });
  }, [wantTour]);

  // the steps whose part is on screen, once the screen has settled; none: the tour ends
  useEffect(() => {
    if (!touring || tourList) return;
    const timer = setTimeout(() => {
      const shown = new Set((Object.keys(sizes) as HomePart[]).filter((p) => (sizes[p] ?? 0) > 0));
      const steps = tourSteps(shown);
      if (steps.length === 0) {
        endTour();
        return;
      }
      setTourList(steps);
      scrollToPart(TOUR_PART[steps[0]!]);
    }, TOUR_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [touring, tourList, sizes, endTour, scrollToPart]);

  const tourStep = touring && tourList ? (tourList[tourAt] ?? null) : null;
  const tourPart = tourStep ? TOUR_PART[tourStep] : null;
  /** Another step: its part is brought into view and outlined. */
  const goStep = (index: number) => {
    const step = tourList?.[index];
    if (!step) return;
    setTourAt(index);
    scrollToPart(TOUR_PART[step]);
  };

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

  const partProps = { onSize: onPartSize, register: registerPart };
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
      {showWelcome ? <Welcome onClose={endTour} onTour={startTour} onPart={scrollToPart} /> : null}
      <TourPart part="hub" on={tourPart === "hub"} {...partProps}>
        <Hub />
      </TourPart>
      <AVous refreshKey={refreshKey} />
      <TourPart part="agenda" on={tourPart === "agenda"} {...partProps}>
        <Agenda refreshKey={refreshKey} />
      </TourPart>
      <MineTiles refreshKey={refreshKey} />
      <TourPart part="news" on={false} {...partProps}>
        <StoreNews refreshKey={refreshKey} />
      </TourPart>
      <TourPart part="feed" on={tourPart === "feed"} {...partProps}>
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
      </TourPart>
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
    <View style={{ gap: 22, paddingTop: 18, paddingBottom: tourStep ? 220 : 0 }}>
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
        renderItem={({ item }) =>
          item.type === "day" ? (
            <DayRow day={item.day} count={item.count} />
          ) : (
            <View style={{ paddingBottom: 14 }}>
              <FeedCard
                card={item.card}
                now={now}
                actions={actions}
                followed={
                  item.card.target.profileId ? followed.ids.has(item.card.target.profileId) : false
                }
              />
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
      {touring && tourList ? (
        <HomeTour steps={tourList} at={tourAt} onStep={goStep} onEnd={endTour} />
      ) : null}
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
