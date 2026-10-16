import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextInput,
} from "react-native";

import {
  Button,
  Divider,
  EmptyState,
  Icon,
  ListRow,
  Screen,
  Sheet,
  Skeleton,
  Text,
  useToast,
} from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { TicketSheet, type TicketPreset } from "@/features/settings";
import { toApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { webOrigin } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { dashboardHref, ROUTES, scanReportHref, storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { list, obj, str, tabCount, tintTextToken, tintTokens, type Any } from "../logic";
import { follow, storePage, unfollow, type StorePage } from "../store/api";
import { LAYOUT_FIRST_NAME, LAYOUT_TABS, type OwnerMode, type Tab } from "../store/data";
import { layoutOf, shownTab } from "../store/rules";
import { DisplaySheet } from "./DisplaySheet";
import { FactsRecord } from "./FactsRecord";
import { Hero } from "./Hero";
import { BuyerViewBar, OwnerModes } from "./OwnerTools";
import { Showcase } from "./Showcase";
import { StoreSide } from "./StoreSide";
import { StoreTabs } from "./StoreTabs";
import { COMPOSE_STORE_HREF } from "./tabs/PostsTab";

type Load = "loading" | "ready" | "missing" | "error";

/**
 * A store's page on the phone (docs/design/store-desktop.dc.html; the website's
 * features/store): public, no sign-in. The shop front, the facts record kept by TrustLinkTN
 * (never the score), the tabs of its layout (sticky while scrolling; Journal opens on the posts,
 * Catalogue on the products), the side cards under them, and the main actions fixed at the
 * bottom: follow (and "me prévenir"), share. Its owner sees the same page with her three ways to
 * look at it ("Ma vue" with her tools, "Modifier": the cover, the logo and her words in place,
 * "Vue acheteur": what a buyer sees, with "Revenir à ma vue"), and "Affichage".
 */
export function StorePageScreen({ slug }: { slug: string }) {
  const t = useTranslations("store");
  const tErr = useTranslations("errors");
  const tCommon = useTranslations("common.actions");
  const auth = useAuth();
  const ready = !auth.isRestoring;
  const [page, setPage] = useState<StorePage | null>(null);
  const [load, setLoad] = useState<Load>("loading");
  const [tick, setTick] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const shown = useRef(false);

  // The page is read once the session is back (a signed-in reader sees "vous et cette boutique").
  useEffect(() => {
    if (!ready || !slug) return;
    const c = new AbortController();
    storePage(slug, c.signal).then(
      (p) => {
        shown.current = true;
        setPage(p);
        setLoad("ready");
        setRefreshing(false);
      },
      (e: unknown) => {
        if (c.signal.aborted) return;
        setRefreshing(false);
        if (shown.current) return; // keep the page shown; the pull simply ends
        const status = toApiError(e).status;
        setLoad(status === 404 || status === 403 ? "missing" : "error");
      },
    );
    return () => c.abort();
  }, [slug, tick, ready, auth.isSignedIn]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    setTick((n) => n + 1);
    setRefreshKey((n) => n + 1);
  }, []);

  if (load === "missing")
    return (
      <Screen title={t("title")} edges={["top", "bottom"]} testID="store-missing">
        <EmptyState
          icon="storefront"
          title={t("missing")}
          action={
            <Button
              label={`${t("checkInstead")} ›`}
              variant="outline"
              onPress={() => router.replace(ROUTES.check as Href)}
            />
          }
        />
      </Screen>
    );
  if (load === "error")
    return (
      <Screen title={t("title")} edges={["top", "bottom"]}>
        <EmptyState
          icon="alert"
          title={tErr("generic.title")}
          text={tErr("network")}
          action={
            <Button
              label={tCommon("retry")}
              variant="outline"
              icon="refresh"
              onPress={() => {
                setLoad("loading");
                setTick((n) => n + 1);
              }}
            />
          }
        />
      </Screen>
    );
  if (!page || load === "loading") return <Loading />;
  return (
    <Store
      page={page}
      onChanged={() => setTick((n) => n + 1)}
      refreshing={refreshing}
      onRefresh={refresh}
      refreshKey={refreshKey}
    />
  );
}

function Loading() {
  return (
    <Screen edges={["top", "bottom"]} testID="store-loading">
      <Skeleton height={170} radius={22} />
      <View
        style={{
          flexDirection: "row",
          gap: 12,
          alignItems: "flex-end",
          marginTop: -40,
          paddingHorizontal: 6,
        }}
      >
        <Skeleton height={96} width={96} radius={26} />
      </View>
      <Skeleton height={28} width="60%" />
      <Skeleton height={14} width="45%" />
      <Skeleton height={240} radius={18} />
    </Screen>
  );
}

function Store({
  page,
  onChanged,
  refreshing,
  onRefresh,
  refreshKey,
}: {
  page: StorePage;
  onChanged: () => void;
  refreshing: boolean;
  onRefresh: () => void;
  refreshKey: number;
}) {
  const t = useTranslations("store");
  const tApp = useTranslations("app.storePage");
  const theme = useTheme();
  const toast = useToast();
  const p = page as unknown as Any;
  const viewer = obj(p.viewer);
  const isOwner = viewer.is_owner === true;
  const [mode, setMode] = useState<OwnerMode>("mine");
  const ownTools = isOwner && mode !== "buyer";
  const editing = isOwner && mode === "edit";
  const layout = layoutOf(str(p.layout_code));
  const tabs = LAYOUT_TABS[layout];
  const [picked, setPicked] = useState<Tab | null>(null);
  const tab = shownTab(picked, layout);
  const tint = tintTokens(p.tint_code);
  const tintText = tintTextToken(p.tint_code, theme.mode);
  const name = str(p.name);
  const slug = str(p.slug);
  const link = `${webOrigin()}${storeHref(slug)}`;
  const accounts = list(obj(p.verification).accounts);

  const [q, setQ] = useState("");
  const [display, setDisplay] = useState(false);
  const [more, setMore] = useState(false);
  const [report, setReport] = useState(false);
  const [follows, setFollows] = useState(viewer.follows === true);
  const [notify, setNotify] = useState(viewer.notify_products === true);
  // a reloaded page brings the server's answer back (derived during render, not in an effect)
  const served = `${viewer.follows === true}/${viewer.notify_products === true}`;
  const [seen, setSeen] = useState(served);
  if (seen !== served) {
    setSeen(served);
    setFollows(viewer.follows === true);
    setNotify(viewer.notify_products === true);
  }

  // the tabs stay on top while scrolling; a tab change brings their start back into view
  const scrollRef = useRef<ScrollView>(null);
  const stripRef = useRef<ScrollView>(null);
  const searchRef = useRef<TextInput>(null);
  const tabsY = useRef(0);
  const scrollY = useRef(0);
  const tabX = useRef<Partial<Record<Tab, number>>>({});
  // the guide "Premiers pas" lights the facts record up ("Les faits de votre boutique"); the page
  // scrolls to it when the guide shows it
  const factsY = useRef(0);
  const facts = useGuideAnchor("facts-record", {
    reveal: () =>
      scrollRef.current?.scrollTo({
        y: Math.max(0, factsY.current - 28),
        animated: !theme.reducedMotion,
      }),
  });
  const later = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (later.current) clearTimeout(later.current);
    },
    [],
  );
  /** Open a sheet once the one closing has slid away (two sheets never stack). */
  const afterSheet = (fn: () => void) => {
    if (later.current) clearTimeout(later.current);
    later.current = setTimeout(fn, theme.reducedMotion ? 0 : theme.durations.slow);
  };

  const goTab = (k: Tab) => {
    setPicked(k);
    if (scrollY.current > tabsY.current)
      scrollRef.current?.scrollTo({ y: tabsY.current, animated: !theme.reducedMotion });
    const x = tabX.current[k];
    if (x != null)
      stripRef.current?.scrollTo({ x: Math.max(0, x - 40), animated: !theme.reducedMotion });
  };
  const openSearch = () => {
    goTab("products");
    setTimeout(() => searchRef.current?.focus(), 80);
  };
  const onQ = (v: string) => {
    setQ(v);
    if (v && tab !== "products") setPicked("products");
  };
  const onMode = (m: OwnerMode) => {
    setMode(m);
    if (m === "buyer") setDisplay(false);
  };

  const copyLink = async () => {
    setMore(false);
    try {
      await Clipboard.setStringAsync(link);
      toast.show(t("copied"), "success");
    } catch {
      toast.show(link);
    }
  };
  const share = async () => {
    setMore(false);
    try {
      await Share.share(
        Platform.OS === "ios"
          ? { url: link, message: tApp("shareTitle", { name }) }
          : { message: `${tApp("shareTitle", { name })}\n${link}`, title: name },
        { dialogTitle: t("share") },
      );
    } catch {
      await copyLink(); // no share sheet here (the browser preview): the link is copied
    }
  };

  const toggleFollow = async () => {
    if (!viewer.signed_in) {
      router.push(ROUTES.signIn as Href);
      return;
    }
    const next = !follows;
    setFollows(next);
    try {
      if (next) await follow(str(p.profile_id));
      else await unfollow(str(p.profile_id));
    } catch {
      setFollows(!next);
    }
  };
  const toggleNotify = async () => {
    const next = !notify;
    setNotify(next);
    try {
      await follow(str(p.profile_id), next);
      setFollows(true);
      toast.show(tApp(next ? "notifyOn" : "notifyOff"), "success");
    } catch {
      setNotify(!next);
    }
  };

  // a ticket (not a dispute): the page, its words or its pictures; a guest signs in first
  const openReport = () => {
    setMore(false);
    if (!viewer.signed_in) {
      router.push(ROUTES.signIn as Href);
      return;
    }
    afterSheet(() => setReport(true));
  };
  const ticket: TicketPreset = {
    subject: "store",
    targetType: "store",
    targetId: str(p.profile_id),
    targetLabel: name,
  };

  const iconButton = { width: 48, paddingHorizontal: 0 } as const;
  const shareButton = (
    <Button
      icon="share"
      variant="outline"
      size="lg"
      accessibilityLabel={t("share")}
      style={iconButton}
      onPress={() => void share()}
    />
  );
  const footer = ownTools ? (
    // her own view: add a product, write as the store, the display panel, share
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Button
        testID="store-owner-add"
        label={t("owner.product")}
        icon="plus"
        size="lg"
        style={{ flex: 1, paddingHorizontal: 10 }}
        onPress={() => router.push(`${dashboardHref("products")}?product=new` as Href)}
      />
      <Button
        testID="store-owner-write"
        label={t("owner.write")}
        icon="pencil"
        variant="outline"
        size="lg"
        style={{ flex: 1, paddingHorizontal: 10 }}
        onPress={() => router.push(COMPOSE_STORE_HREF as Href)}
      />
      <Button
        testID="store-display-toggle"
        icon="sliders"
        variant="secondary"
        size="lg"
        accessibilityLabel={t("display.button")}
        aria-selected={display}
        style={iconButton}
        onPress={() => setDisplay(true)}
      />
      {shareButton}
    </View>
  ) : isOwner ? (
    // her page as a buyer sees it: the button is there, she cannot follow herself
    <View style={{ gap: 10 }}>
      <BuyerViewBar onBack={() => setMode("mine")} />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button label={t("follow")} icon="plus" size="lg" disabled style={{ flex: 1 }} />
        {shareButton}
      </View>
    </View>
  ) : (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Button
        testID="store-follow"
        label={t(follows ? "following" : "follow")}
        icon={follows ? "check" : "plus"}
        variant={follows ? "outline" : "primary"}
        size="lg"
        aria-selected={follows}
        style={{ flex: 1 }}
        onPress={() => void toggleFollow()}
      />
      {viewer.signed_in && follows ? (
        <Button
          testID="store-notify"
          icon="bell"
          variant={notify ? "secondary" : "outline"}
          size="lg"
          accessibilityLabel={t("notify")}
          aria-selected={notify}
          style={{ ...iconButton, borderColor: notify ? theme.colors.text : theme.colors.lineHi }}
          onPress={() => void toggleNotify()}
        />
      ) : null}
      {shareButton}
    </View>
  );

  return (
    <Screen
      scroll={false}
      edges={["top", "bottom"]}
      contentStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 }}
      footer={footer}
      testID="store-page"
    >
      <ScrollView
        ref={scrollRef}
        stickyHeaderIndices={[1]}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
          scrollY.current = e.nativeEvent.contentOffset.y;
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
      >
        {/* 0: her three views, the shop front, the notices, the facts record */}
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 16 }}>
          {isOwner ? <OwnerModes mode={mode} onMode={onMode} /> : null}
          <Hero
            page={p}
            layout={layout}
            tint={{ ...tint, text: tintText }}
            isOwner={isOwner}
            editing={editing}
            onSaved={onChanged}
            onMore={() => setMore(true)}
          />
          {viewer.preview === true ? (
            // the owner of a store in preparation sees its page before anyone else
            <View
              testID="store-preview"
              style={{
                gap: 6,
                padding: 14,
                borderRadius: theme.radii.lg,
                borderWidth: 1,
                borderColor: theme.colors.lineHi,
                backgroundColor: theme.colors.panel,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icon name="eye" size={14} />
                <Text size={13.5} weight={700}>
                  {t("preview.k")}
                </Text>
              </View>
              <Text size={13} tone="muted">
                {t("preview.text")}
              </Text>
              <Pressable
                accessibilityRole="link"
                onPress={() => router.push(ROUTES.setup as Href)}
                hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
              >
                <Text size={13.5} weight={700}>
                  {t("preview.go")} ›
                </Text>
              </Pressable>
            </View>
          ) : null}
          {p.status === "paused" || p.status === "closed" ? (
            // a paused store keeps its products (nobody can order); a closed one keeps its facts,
            // reviews and disputes, never its shop
            <View
              testID="store-state"
              style={{
                flexDirection: "row",
                gap: 8,
                padding: 12,
                borderRadius: theme.radii.lg,
                borderWidth: 1,
                borderColor: theme.colors.warnText,
                backgroundColor: theme.colors.warnBg,
              }}
            >
              <Icon name="clock" size={14} tone="warnText" />
              <Text size={13} weight={700} tone="warnText" style={{ flex: 1 }}>
                {t(p.status === "paused" ? "state.paused" : "state.closed")}
              </Text>
            </View>
          ) : null}
          <View
            {...facts}
            onLayout={(e: LayoutChangeEvent) => {
              factsY.current = e.nativeEvent.layout.y;
              facts.onLayout(e);
            }}
          >
            <FactsRecord facts={obj(p.facts)} tint={tint.deep} tintText={tintText} />
          </View>
        </View>

        {/* 1: the tabs of its layout (sticky) */}
        <View
          onLayout={(e: LayoutChangeEvent) => {
            tabsY.current = e.nativeEvent.layout.y;
          }}
          style={{
            flexDirection: "row",
            alignItems: "stretch",
            backgroundColor: theme.colors.bg,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line,
          }}
        >
          <ScrollView
            ref={stripRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityRole="tablist"
            accessibilityLabel={t("tabsAria")}
            contentContainerStyle={{ paddingHorizontal: 8 }}
            style={{ flex: 1 }}
          >
            {tabs.map((k) => {
              const on = tab === k;
              const n = tabCount(k, obj(p.counts));
              return (
                <Pressable
                  key={k}
                  testID={`store-tab-${k}`}
                  accessibilityRole="tab"
                  aria-selected={on}
                  onLayout={(e: LayoutChangeEvent) => {
                    tabX.current[k] = e.nativeEvent.layout.x;
                  }}
                  onPress={() => goTab(k)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 7,
                    height: 50,
                    paddingHorizontal: 12,
                  }}
                >
                  <Text face="display" weight={700} size={15.5} tone={on ? "text" : "muted"}>
                    {LAYOUT_FIRST_NAME[layout] === k
                      ? t(`layoutTab.${layout as "journal" | "catalogue"}`)
                      : t(`tabs.${k}`)}
                  </Text>
                  {n > 0 ? (
                    <View
                      style={{
                        height: 18,
                        paddingHorizontal: 6,
                        justifyContent: "center",
                        borderRadius: theme.radii.pill,
                        backgroundColor: theme.colors.panel2,
                      }}
                    >
                      <Text face="mono" size={10.5} weight={500} tone="muted" lineHeight={14}>
                        {n}
                      </Text>
                    </View>
                  ) : null}
                  <View
                    style={{
                      position: "absolute",
                      start: 10,
                      end: 10,
                      bottom: 0,
                      height: 3,
                      borderTopLeftRadius: theme.radii.bar,
                      borderTopRightRadius: theme.radii.bar,
                      backgroundColor: on ? theme.colors[tint.deep] : "transparent",
                    }}
                  />
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tApp("search")}
            onPress={openSearch}
            style={({ pressed }) => ({
              width: 50,
              alignItems: "center",
              justifyContent: "center",
              borderStartWidth: 1,
              borderStartColor: theme.colors.line,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Icon name="search" size={18} />
          </Pressable>
        </View>

        {/* 2: the tab, then the side cards */}
        <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 28, gap: 24 }}>
          {tab === "showcase" ? (
            <Showcase
              page={p}
              tint={tint.deep}
              onAll={() => goTab("products")}
              onPosts={() => goTab("posts")}
            />
          ) : (
            <StoreTabs
              tab={tab}
              page={p}
              q={q}
              onQ={onQ}
              searchRef={searchRef}
              owner={ownTools}
              editing={editing}
              layout={layout}
              refreshKey={refreshKey}
              onSaved={onChanged}
            />
          )}
          <StoreSide page={p} onInfos={() => goTab("infos")} />
        </View>
      </ScrollView>

      {/* "Plus": the website's menu, as a sheet */}
      <Sheet open={more} onClose={() => setMore(false)} title={name}>
        <Text face="mono" size={12.5} tone="muted">
          trustlinktn.tn/
          <Text face="mono" size={12.5} weight={700}>
            {slug}
          </Text>
        </Text>
        <View
          style={{
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderColor: theme.colors.line,
            overflow: "hidden",
          }}
        >
          {accounts[0] ? (
            <>
              <ListRow
                icon="verify"
                title={t("menu.check")}
                onPress={() => {
                  setMore(false);
                  router.push(scanReportHref(str(accounts[0]!.url)) as Href);
                }}
              />
              <Divider inset={44} />
            </>
          ) : null}
          <ListRow
            icon="claims"
            title={t("menu.claim")}
            onPress={() => {
              setMore(false);
              router.push(`${ROUTES.newClaim}?about=store` as Href);
            }}
          />
          <Divider inset={44} />
          {isOwner ? null : (
            <>
              <ListRow
                testID="store-report"
                icon="flag"
                title={t("menu.report")}
                onPress={openReport}
              />
              <Divider inset={44} />
            </>
          )}
          <ListRow
            icon="tag"
            title={t("menu.products")}
            onPress={() => {
              setMore(false);
              goTab("products");
            }}
          />
          <Divider inset={44} />
          <ListRow
            icon="copy"
            title={capitalise(t("copyLink"))}
            onPress={() => void copyLink()}
            chevron={false}
          />
          <Divider inset={44} />
          <ListRow icon="share" title={t("share")} onPress={() => void share()} chevron={false} />
        </View>
      </Sheet>

      {ownTools ? (
        <DisplaySheet
          page={p}
          open={display}
          onClose={() => setDisplay(false)}
          onSaved={onChanged}
          onPreview={() => {
            setDisplay(false);
            setMode("buyer");
          }}
        />
      ) : null}
      {isOwner ? null : (
        <TicketSheet open={report} onClose={() => setReport(false)} preset={ticket} />
      )}
    </Screen>
  );
}

/** "copier le lien" -> "Copier le lien" (a menu row starts with a capital; Arabic has none). */
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
