import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";

import { Button, Header, Pill, Screen, Segmented, Skeleton, Text, Title } from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { ViewSwitch } from "@/features/home";
import { TitleActions } from "@/features/shell";
import { useAuth } from "@/lib/auth";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  getCommunities,
  getCommunityFeed,
  recordSharedViews,
  type Community,
  type CommunityTab,
  type PostCard as Post,
} from "../api";
import { effectiveTab, emptyKey, linkMode, mergePosts, prependPost, tabsFor } from "../data";
import { CommunityHeader } from "./CommunityHeader";
import { ComposerSheet, type ComposerLink } from "./ComposerSheet";
import { PostCard } from "./PostCard";
import { ActiveFilters, FilterSheet } from "./FeedFilters";
import { CommunitiesRow, ForYouCard, ProposeCard, useSubjects } from "./SideParts";

/** The composer's mode from a link: `?compose=store`, `?share_dispute=<case>` (null: none). */
function linkOf(p: { compose?: string; share_dispute?: string }): ComposerLink | null {
  if (p.compose !== "store" && !p.share_dispute) return null;
  return {
    mode: linkMode({ compose: p.compose, shareDispute: p.share_dispute }),
    caseNumber: p.share_dispute ?? null,
  };
}

interface Page {
  key: string;
  status: "ready" | "error";
  items: Post[];
  next: string | null;
}

/**
 * The Communautés tab (website home `?feed=community`: `CommunityView` + its right column, drawing
 * home-desktop "Communautés"), in one column: the title row (the assistant, the bell or a guest's
 * preferences), the website's Litiges / Communautés / Marché switch, the feed's tabs, what moved
 * for the reader, her communities then some to discover (one row), the open community, the feed's
 * title with "Filtrer" (the communities as chips and the week's subjects, in a sheet; what is on
 * shows as chips), then the posts (pull to refresh, more on reaching the end). "Poser une question"
 * stays at the bottom and opens the composer sheet. Sorting is the feed's own: never paid, never a
 * ranking.
 *
 * Links in: `/communities?community=<slug>` (a search result, a proposal, a notice), `?subject=<key>`,
 * `?share=<product id>` (the product to share in a post, as from "Ma boutique" or the Marché),
 * `?compose=store` (a verified store writes as its store: "Publier depuis votre page", the set-up's
 * first post) and `?share_dispute=<case>` ("Dans une communauté" on a dispute): the composer opens
 * with it, in that mode.
 */
export function CommunitiesScreen() {
  const t = useTranslations("home.community");
  const tc = useTranslations("home.composer");
  const tTabs = useTranslations("shell.tabs");
  const app = useTranslations("app.communities");
  const theme = useTheme();
  const auth = useAuth();
  const signedIn = auth.isSignedIn;
  const params = useLocalSearchParams<{
    community?: string;
    subject?: string;
    share?: string;
    compose?: string;
    share_dispute?: string;
  }>();

  const [chosenTab, setChosenTab] = useState<CommunityTab | null>(null);
  const tab = effectiveTab(chosenTab, signedIn);
  const [community, setCommunity] = useState<string | null>(params.community ?? null);
  const [subject, setSubject] = useState<string | null>(params.subject ?? null);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [link, setLink] = useState<ComposerLink | null>(() => linkOf(params));
  const [composer, setComposer] = useState(Boolean(params.share) || link !== null);
  const [shareId, setShareId] = useState<string | null>(params.share ?? null);
  const [now, setNow] = useState(() => new Date());
  const [filtering, setFiltering] = useState(false);
  const list = useRef<FlatList<Post>>(null);
  // the guide "Premiers pas" lights the first post up (or the empty feed); the list scrolls to it,
  // just under its head
  const headerH = useRef(0);
  const anchor = useGuideAnchor("communities", {
    reveal: () =>
      list.current?.scrollToOffset({
        offset: Math.max(0, headerH.current - 16),
        animated: !theme.reducedMotion,
      }),
  });

  // links in (a shared product, a mode, a dispute, a community, a subject) while the tab is open
  const [linked, setLinked] = useState(params);
  if (
    params.share !== linked.share ||
    params.community !== linked.community ||
    params.subject !== linked.subject ||
    params.compose !== linked.compose ||
    params.share_dispute !== linked.share_dispute
  ) {
    setLinked(params);
    if (params.share && params.share !== linked.share) {
      setShareId(params.share);
      setComposer(true);
    }
    if (
      (params.compose && params.compose !== linked.compose) ||
      (params.share_dispute && params.share_dispute !== linked.share_dispute)
    ) {
      setLink(linkOf(params));
      setComposer(true);
    }
    if (params.community && params.community !== linked.community) setCommunity(params.community);
    if (params.subject && params.subject !== linked.subject) setSubject(params.subject);
  }

  useEffect(() => {
    const controller = new AbortController();
    getCommunities(controller.signal).then(setCommunities, () => undefined);
    return () => controller.abort();
  }, [signedIn, refreshKey]);

  const key = `${tab}|${community ?? ""}|${subject ?? ""}|${attempt}|${signedIn}|${refreshKey}`;
  useEffect(() => {
    if (auth.isRestoring) return;
    const controller = new AbortController();
    getCommunityFeed(tab, community, null, controller.signal, subject).then(
      (p) => {
        setPage({ key, status: "ready", items: p.items, next: p.next });
        setRefreshing(false);
        recordSharedViews(p.items);
      },
      () => {
        if (controller.signal.aborted) return;
        setPage({ key, status: "error", items: [], next: null });
        setRefreshing(false);
      },
    );
    return () => controller.abort();
  }, [key, tab, community, subject, auth.isRestoring]);

  const loading = page?.key !== key;
  const items = useMemo(() => (page?.key === key ? page.items : []), [page, key]);
  const next = page?.key === key ? page.next : null;
  const open = communities.find((c) => c.slug === community) ?? null;
  const animated = useMemo(
    () => new Set(communities.filter((c) => c.viewer.is_animateur).map((c) => c.slug)),
    [communities],
  );

  const loadMore = useCallback(async () => {
    if (!next || loadingMore || loading) return;
    setLoadingMore(true);
    const more = await getCommunityFeed(tab, community, next, undefined, subject).catch(() => null);
    if (more) {
      setPage((prev) =>
        prev && prev.key === key
          ? { ...prev, items: mergePosts(prev.items, more.items), next: more.next }
          : prev,
      );
      recordSharedViews(more.items);
    }
    setLoadingMore(false);
  }, [next, loadingMore, loading, tab, community, subject, key]);

  const refresh = () => {
    setRefreshing(true);
    setNow(new Date());
    setRefreshKey((n) => n + 1);
  };

  const pick = (slug: string | null) => {
    setCommunity((prev) => (slug !== null && prev === slug ? null : slug));
    list.current?.scrollToOffset({ offset: 0, animated: !theme.reducedMotion });
  };
  /** "Ouvrir #…" (a decided proposal): that community, never a toggle. */
  const openCommunity = (slug: string) => {
    setCommunity(slug);
    list.current?.scrollToOffset({ offset: 0, animated: !theme.reducedMotion });
  };

  // the week's subjects (in "Filtrer") and what is on, shown under the feed's title
  const subjects = useSubjects(community, refreshKey);
  const subjectLabel = subjects.find((s) => s.key === subject)?.label ?? subject;
  const filtersOn = [
    ...(community ? [{ key: "community", label: `#${open?.name ?? community}` }] : []),
    ...(subject && subjectLabel ? [{ key: "subject", label: subjectLabel }] : []),
  ];
  const removeFilter = (which: string) => (which === "community" ? pick(null) : setSubject(null));

  const header = (
    <View
      style={{ gap: 16, paddingBottom: 14 }}
      onLayout={(e) => {
        headerH.current = e.nativeEvent.layout.height;
      }}
    >
      <Header title={tTabs("communities")} titleLines={0} end={<TitleActions id="communities" />} />
      <ViewSwitch value="communities" testID="communities-views" />
      <Segmented<CommunityTab>
        testID="community-tabs"
        options={tabsFor(signedIn).map((k) => ({ id: k, label: t(`tabs.${k}`) }))}
        value={tab}
        onChange={setChosenTab}
      />
      <ForYouCard refreshKey={refreshKey} onPick={(slug) => pick(slug)} />
      <CommunitiesRow
        refreshKey={refreshKey}
        active={community}
        onPick={(slug) => pick(slug)}
        onJoined={() => setRefreshKey((n) => n + 1)}
      />
      {open ? (
        <CommunityHeader
          key={open.slug}
          community={open}
          refreshKey={refreshKey}
          onChange={(nextOne) =>
            setCommunities((prev) => prev.map((c) => (c.slug === nextOne.slug ? nextOne : c)))
          }
        />
      ) : null}
      <View
        style={{
          gap: 10,
          paddingBottom: 8,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.line2,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Title size={19} numberOfLines={1}>
              {t("title", { tab: t(`tabs.${tab}`) })}
            </Title>
            <Text face="mono" size={12} tone="faint">
              {loading ? t("loading") : t("count", { n: items.length })}
            </Text>
          </View>
          <Pill
            testID="community-filter-open"
            icon="sliders"
            label={app("filter")}
            badge={filtersOn.length || undefined}
            onPress={() => setFiltering(true)}
          />
        </View>
        <ActiveFilters items={filtersOn} onRemove={removeFilter} />
      </View>
    </View>
  );
  const empty = loading ? (
    <View style={{ gap: 14 }} accessibilityLabel={t("loading")}>
      <Skeleton height={200} radius={theme.radii.xl} />
      <Skeleton height={200} radius={theme.radii.xl} />
    </View>
  ) : page?.status === "error" ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
      <Text size={14} tone="muted" style={{ flex: 1 }}>
        {t("error")}
      </Text>
      <Button
        variant="secondary"
        size="sm"
        label={t("retry")}
        onPress={() => setAttempt((n) => n + 1)}
      />
    </View>
  ) : (
    <View {...anchor}>
      <Text size={14} tone="muted" style={{ paddingVertical: 12 }}>
        {t(emptyKey(tab))}
      </Text>
    </View>
  );

  const footer = (
    <View style={{ gap: 18, paddingTop: 14, paddingBottom: 28 }}>
      {next && !loading ? (
        loadingMore ? (
          <ActivityIndicator color={theme.colors.red} />
        ) : (
          <Button
            variant="secondary"
            style={{ alignSelf: "center" }}
            label={t("more")}
            onPress={() => void loadMore()}
          />
        )
      ) : null}
      <ProposeCard refreshKey={refreshKey} onOpen={openCommunity} />
    </View>
  );

  return (
    <Screen
      scroll={false}
      contentStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 }}
      testID="communities-tab"
      footer={
        signedIn ? (
          <Button
            testID="composer-open"
            block
            size="lg"
            icon="plus"
            label={tc("send.question")}
            onPress={() => setComposer(true)}
          />
        ) : (
          <View style={{ gap: 8 }}>
            <Text size={13.5} tone="muted">
              {tc("signedOut")}
            </Text>
            <Button
              block
              label={tc("signIn")}
              onPress={() =>
                router.push(`${ROUTES.signIn}?next=${encodeURIComponent("/communities")}` as Href)
              }
            />
          </View>
        )
      }
    >
      <FlatList
        ref={list}
        testID="community-feed"
        data={loading ? [] : items}
        keyExtractor={(p) => p.id}
        renderItem={({ item, index }) => {
          const card = (
            <PostCard
              post={item}
              now={now}
              signedIn={signedIn}
              animateur={animated.has(item.community.slug)}
            />
          );
          return index === 0 ? <View {...anchor}>{card}</View> : card;
        }}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8 }}
        keyboardShouldPersistTaps="handled"
        onEndReachedThreshold={0.4}
        onEndReached={() => void loadMore()}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
      />
      <FilterSheet
        open={filtering}
        onClose={() => setFiltering(false)}
        communities={communities}
        community={community}
        onCommunity={(slug) => pick(slug)}
        subjects={subjects}
        subject={subject}
        onSubject={setSubject}
      />
      {signedIn ? (
        <ComposerSheet
          open={composer}
          onClose={() => setComposer(false)}
          communities={communities}
          initial={community}
          shareId={shareId}
          onShareRemoved={() => {
            setShareId(null);
            router.setParams({ share: undefined });
          }}
          link={link}
          onLinkUsed={() => {
            if (!params.compose && !params.share_dispute) return;
            router.setParams({ compose: undefined, share_dispute: undefined });
          }}
          onPosted={(post) =>
            setPage((prev) =>
              prev && prev.key === key ? { ...prev, items: prependPost(prev.items, post) } : prev,
            )
          }
        />
      ) : null}
    </Screen>
  );
}
