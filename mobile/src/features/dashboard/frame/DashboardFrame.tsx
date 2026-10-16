import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useRef, useState, type ReactNode, type RefObject } from "react";
import { KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  Badge,
  Button,
  Card,
  Divider,
  Header,
  hitSlopFor,
  Icon,
  IconButton,
  KEYBOARD_BEHAVIOR,
  ListRow,
  Screen,
  ScreenFooter,
  Sheet,
  Skeleton,
  Text,
  tick,
  useFieldInView,
  useFooterInset,
  type IconName,
} from "@/components/ui";
import { useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { ROUTES, storeHref } from "@/lib/routes";
import { useTheme, type ThemeColors } from "@/theme";

import { productEditorHref, tabHref, tokenOfVar } from "../logic";
import {
  DASH_SUB_HREF,
  DASH_SUBS,
  TINT_VAR,
  TOUR,
  tourStep,
  visibleTabs,
  type DashTabId,
} from "../shell/dashboard/data";
import { refreshDashboardCounts, useDashHead, type DashHead } from "./head";
import { StoreSearch } from "./StoreSearch";
import { Tour } from "./Tour";

export interface DashboardFrameProps {
  /** The tab shown (its colour group, its job line). */
  tab: DashTabId;
  /** The section shown (tabs with sections only; see `useDashSub`). */
  sub?: string | null;
  onSub?: (sub: string) => void;
  /** The tab's own content: mounted only for a signed-in verified store. */
  children?: ReactNode;
  /** Pull to refresh: the frame asks its numbers again and waits for this. */
  onRefresh?: () => unknown;
  /** Fixed at the bottom (the screen's main action, a bulk bar). */
  footer?: ReactNode;
  /** `false` when the content brings its own list (FlatList): the frame then stays on top. */
  scroll?: boolean;
  testID?: string;
}

/** The tabs whose number asks for action now (red), as drawn. */
const HOT = new Set<DashTabId>(["today", "reputation"]);

/** "Ma boutique" is pushed above the tabs: only the top is kept clear; the footer keeps the bottom. */
const EDGES: ("top" | "bottom")[] = ["top"];

/** A section switch is drawn 36 px high; its touch area is 44. */
const SUB_HEIGHT = 36;
const SUB_SLOP = hitSlopFor(SUB_HEIGHT);

/**
 * The frame of every "Ma boutique" tab on the phone (drawing dashboard-desktop, the website's
 * DashboardFrame), short on a phone: the title with the store and what the public sees under it,
 * three icons (the search; "⋯" = "Voir comme un acheteur", "Visite guidée"; "+" = a new product, an
 * order taken off the Marché, both in a sheet), the nine tabs in their four colour groups with
 * their numbers (a strip that scrolls sideways and stays on top), the tab's job line and its
 * sections, the tour. "Ma boutique" is for a verified store only
 * (`has_verified_store`): anyone else sees why, and the way to "Mise en route".
 *
 *   <DashboardFrame tab="delivery" sub={sub} onSub={setSub} onRefresh={reload}>…</DashboardFrame>
 */
export function DashboardFrame(props: DashboardFrameProps) {
  const t = useTranslations("dashboard");
  const tApp = useTranslations("app.dashboard");
  const tErr = useTranslations("errors.codes");
  const { me, loading, isSignedIn } = useMe();

  if (loading)
    return (
      <Screen title={t("title")}>
        <Skeleton height={44} radius={12} />
        <Skeleton height={120} radius={16} />
        <Skeleton height={120} radius={16} />
      </Screen>
    );
  if (!isSignedIn || !me)
    return (
      <Screen title={t("title")} testID="dashboard-signed-out">
        <Card>
          <View style={{ gap: 12 }}>
            <Text tone="muted">{tErr("unauthorized")}</Text>
            <Button label={tApp("signIn")} onPress={() => router.push("/sign-in" as Href)} />
          </View>
        </Card>
      </Screen>
    );
  if (!me.verified_store)
    return (
      <Screen title={t("title")} testID="dashboard-denied">
        <Card>
          <View style={{ gap: 12 }}>
            <Text tone="muted">{t("denied")}</Text>
            <Button
              label={t("deniedLink")}
              variant="outline"
              iconEnd="chevronRight"
              onPress={() => router.push(ROUTES.setup as Href)}
            />
          </View>
        </Card>
      </Screen>
    );
  return <Frame {...props} ownerId={me.id} />;
}

function Frame({
  tab,
  sub,
  onSub,
  children,
  onRefresh,
  footer,
  scroll = true,
  testID,
  ownerId,
}: DashboardFrameProps & { ownerId: string }) {
  const theme = useTheme();
  const t = useTranslations("shell.dashboard");
  const tApp = useTranslations("app.dashboard");
  const tDash = useTranslations("dashboard");
  const head = useDashHead(true, ownerId);
  const params = useLocalSearchParams<{ tour?: string }>();
  const step = tourStep(typeof params.tour === "string" ? params.tour : null);
  const tabs = visibleTabs();
  const current = tabs.find((x) => x.id === tab);
  const tint = tokenOfVar(TINT_VAR[current?.tint ?? "red"], "redText");
  const [refreshing, setRefreshing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState<"more" | "add" | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const field = useFieldInView(scrollRef, !theme.reducedMotion);
  const bottomInset = useFooterInset(EDGES);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshDashboardCounts(), Promise.resolve(onRefresh?.())]);
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  // the phone's header: the title, its store line under it, and three icons (search, "⋯", "+");
  // the website's links and "+" buttons wait in two short sheets
  const top = (
    <Header
      back
      backLabel={tApp("back")}
      backTestID="dashboard-back"
      fallback="/(tabs)/profile"
      title={tDash("title")}
      titleSize={22}
      end={
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <IconButton
            icon="search"
            strokeWidth={2.2}
            label={t("searchAria")}
            onPress={() => setSearching(true)}
            testID="dashboard-search-open"
          />
          <IconButton
            icon="more"
            iconSize={20}
            strokeWidth={2.6}
            label={tApp("more")}
            onPress={() => setMenu("more")}
            testID="dashboard-menu-open"
          />
          <IconButton
            icon="plus"
            variant="outline"
            strokeWidth={2.2}
            label={tApp("add")}
            onPress={() => setMenu("add")}
            testID="dashboard-add-open"
          />
        </View>
      }
      below={<StoreLine head={head} />}
    />
  );

  const strip = <TabStrip tab={tab} head={head} tourTab={step !== null ? TOUR[step] : undefined} />;
  const job = <JobLine tab={tab} tint={tint} sub={sub ?? null} onSub={onSub} />;
  // the tour card sits above the footer, and above the phone's bottom safe area
  const tourBottom = (footer ? 84 : 16) + bottomInset;

  return (
    <SafeAreaView
      edges={EDGES}
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      testID={testID}
    >
      <KeyboardAvoidingView behavior={KEYBOARD_BEHAVIOR} style={{ flex: 1 }}>
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            innerViewRef={field.innerRef as RefObject<View>}
            stickyHeaderIndices={[1]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onLayout={field.onLayout}
            onScroll={field.onScroll}
            onScrollEndDrag={field.onScroll}
            onMomentumScrollEnd={field.onScroll}
            scrollEventThrottle={field.scrollEventThrottle}
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingTop: 8,
              paddingBottom: step !== null ? 260 : 28,
              gap: 14,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void refresh()}
                tintColor={theme.colors.red}
                colors={[theme.colors.red]}
                progressBackgroundColor={theme.colors.panel2}
              />
            }
          >
            {top}
            {strip}
            {job}
            {children}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 8, gap: 14 }}>
            {top}
            {strip}
            {job}
            <View style={{ flex: 1 }}>{children}</View>
          </View>
        )}
        {footer ? <ScreenFooter edges={EDGES}>{footer}</ScreenFooter> : null}
      </KeyboardAvoidingView>
      {step !== null ? (
        <Tour
          step={step}
          tint={tokenOfVar(
            TINT_VAR[tabs.find((x) => x.id === TOUR[step])?.tint ?? "red"],
            "redText",
          )}
          bottom={tourBottom}
        />
      ) : null}
      <StoreSearch open={searching} onClose={() => setSearching(false)} />
      <FrameMenus tab={tab} open={menu} head={head} onClose={() => setMenu(null)} />
    </SafeAreaView>
  );
}

/* ---------------------------------------------------------------- pieces */

/** The title's start, past the back arrow (44 px and the row's gap): the store line lines up. */
const TITLE_START = 54;

/** Under the title: "Chic Store ✓ · Résolu à l'amiable" (the store and what the public sees). */
function StoreLine({ head }: { head: DashHead | null }) {
  const t = useTranslations("shell.dashboard");
  const tiers = useTranslations("tiers");
  if (!head)
    return (
      <View style={{ paddingStart: TITLE_START, marginTop: -2 }}>
        <Skeleton height={14} width={170} radius={7} />
      </View>
    );
  const code = head.store.tier;
  return (
    <View
      testID="dashboard-store"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingStart: TITLE_START,
        marginTop: -2,
      }}
    >
      <Text size={13} weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
        {head.store.name}
      </Text>
      <View accessible accessibilityLabel={t("verified")}>
        <Icon name="verify" size={12} tone="redText" />
      </View>
      {code ? (
        <Text size={13} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
          · {tiers(`${code}.label` as "resolved.label")}
        </Text>
      ) : null}
    </View>
  );
}

/** One row of a header sheet: an icon, the words, the chevron (52 px high). */
interface MenuItem {
  key: string;
  icon: IconName;
  label: string;
  testID: string;
  go: () => void;
}

/**
 * The header's two sheets: "⋯" ("Voir comme un acheteur", "Visite guidée") and "+" ("Nouveau
 * produit", "Commande hors Marché"), the website's links and buttons of the header, one tap away.
 */
function FrameMenus({
  tab,
  open,
  head,
  onClose,
}: {
  tab: DashTabId;
  open: "more" | "add" | null;
  head: DashHead | null;
  onClose: () => void;
}) {
  const t = useTranslations("shell.dashboard");
  const tApp = useTranslations("app.dashboard");
  const tEditor = useTranslations("catalogue.editor");
  const tBoard = useTranslations("orders.board");
  const slug = head?.store.slug ?? null;
  const more: MenuItem[] = [
    ...(slug
      ? [
          {
            key: "buyer",
            icon: "eye" as const,
            label: t("seeAsBuyer"),
            testID: "dashboard-see-as-buyer",
            go: () => router.push(storeHref(slug) as Href),
          },
        ]
      : []),
    {
      key: "tour",
      icon: "info",
      label: t("tour.open"),
      testID: "dashboard-tour-open",
      go: () => router.replace(`${tabHref("today")}?tour=0` as Href),
    },
  ];
  const add: MenuItem[] = [
    {
      key: "product",
      icon: "tag",
      label: tEditor("newTitle"),
      testID: "dashboard-new-product",
      go: () => router.push(productEditorHref("new") as Href),
    },
    {
      key: "order",
      icon: "orders",
      label: tBoard("new.title"),
      testID: "dashboard-new-order",
      // on Commandes already: the same page opens its sheet
      go: () =>
        tab === "orders"
          ? router.setParams({ new: "1" })
          : router.push(`${tabHref("orders")}?new=1` as Href),
    },
  ];
  const items = open === "add" ? add : more;
  return (
    <Sheet
      open={open !== null}
      onClose={onClose}
      title={open === "add" ? tApp("add") : tApp("more")}
      testID={open === "add" ? "dashboard-add" : "dashboard-menu"}
    >
      <Card padded={false}>
        {items.map((x, i) => (
          <View key={x.key}>
            {i > 0 ? <Divider /> : null}
            <ListRow
              title={x.label}
              icon={x.icon}
              testID={x.testID}
              onPress={() => {
                onClose();
                x.go();
              }}
            />
          </View>
        ))}
      </Card>
    </Sheet>
  );
}

/** The nine tabs in their colour groups (a thin line between groups), each with its number. */
function TabStrip({
  tab,
  head,
  tourTab,
}: {
  tab: DashTabId;
  head: DashHead | null;
  tourTab?: DashTabId;
}) {
  const theme = useTheme();
  const t = useTranslations("shell.dashboard");
  const tApp = useTranslations("app.dashboard");
  const strip = useRef<ScrollView>(null);
  const placed = useRef(false);
  const counts: Partial<Record<DashTabId, number>> = head
    ? { today: head.today, orders: head.orders, inbox: head.messages, reputation: head.reputation }
    : {};
  return (
    <View
      style={{
        marginHorizontal: -16,
        paddingHorizontal: 8,
        backgroundColor: theme.colors.bg,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line2,
      }}
    >
      <ScrollView
        ref={strip}
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={t("tabsAria")}
        testID="dashboard-tabs"
      >
        {visibleTabs().map((x) => {
          const on = x.id === tab;
          const tc = tokenOfVar(TINT_VAR[x.tint], "redText");
          const n = counts[x.id] ?? 0;
          const toured = tourTab === x.id;
          return (
            <View
              key={x.id}
              style={{ flexDirection: "row", alignItems: "stretch" }}
              onLayout={(e) => {
                if (!on || placed.current) return;
                placed.current = true;
                strip.current?.scrollTo({
                  x: Math.max(0, e.nativeEvent.layout.x - 40),
                  animated: false,
                });
              }}
            >
              {x.sep ? (
                <View
                  style={{
                    width: 1,
                    height: 18,
                    alignSelf: "center",
                    backgroundColor: theme.colors.line,
                    marginHorizontal: 4,
                  }}
                />
              ) : null}
              <Pressable
                accessibilityRole="tab"
                aria-selected={on}
                accessibilityHint={toured ? tApp("tourOn") : undefined}
                testID={`dashboard-tab-${x.id}`}
                onPress={() => {
                  tick();
                  router.replace(tabHref(x.id) as Href);
                }}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  height: 46,
                  paddingHorizontal: 10,
                  borderRadius: theme.radii.md,
                  borderWidth: toured ? 1 : 0,
                  borderColor: theme.colors[tc],
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Icon name={x.icon} size={15} tone={on ? tc : "muted"} />
                <Text
                  size={13.5}
                  weight={on ? 700 : 600}
                  tone={on ? "text" : "muted"}
                  numberOfLines={1}
                >
                  {t(`tabs.${x.id}`)}
                </Text>
                {n ? <Badge count={n} hot={HOT.has(x.id)} /> : null}
                {on ? (
                  <View
                    style={{
                      position: "absolute",
                      start: 8,
                      end: 8,
                      bottom: 0,
                      height: 2,
                      borderRadius: 1,
                      backgroundColor: theme.colors[tc],
                    }}
                  />
                ) : null}
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** "● Aujourd'hui. Tout ce qui vous attend…" and the tab's sections (a switch in the tab's colour). */
function JobLine({
  tab,
  tint,
  sub,
  onSub,
}: {
  tab: DashTabId;
  tint: keyof ThemeColors;
  sub: string | null;
  onSub?: (sub: string) => void;
}) {
  const theme = useTheme();
  const t = useTranslations("shell.dashboard");
  const subs = DASH_SUBS[tab] ?? [];
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            marginTop: 7,
            backgroundColor: theme.colors[tint],
          }}
        />
        <Text size={14} tone="muted" style={{ flex: 1 }}>
          <Text size={14} weight={700}>
            {t(`jobs.${tab}.title`)}
          </Text>{" "}
          {t(`jobs.${tab}.text`)}
        </Text>
      </View>
      {subs.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityLabel={t("subsAria")}
        >
          <View
            style={{
              flexDirection: "row",
              gap: 2,
              padding: 3,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: theme.colors.input,
            }}
          >
            {subs.map((s) => {
              const on = s === sub;
              const href = DASH_SUB_HREF[tab]?.[s];
              return (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  aria-selected={on}
                  testID={`dashboard-sub-${s}`}
                  onPress={() => {
                    if (on) return;
                    if (href) router.replace(href as Href);
                    else onSub?.(s);
                  }}
                  hitSlop={SUB_SLOP}
                  style={{
                    height: SUB_HEIGHT,
                    justifyContent: "center",
                    paddingHorizontal: 13,
                    borderRadius: theme.radii.sm,
                    backgroundColor: on ? theme.colors.panel : "transparent",
                    borderBottomWidth: on ? 2 : 0,
                    borderBottomColor: theme.colors[tint],
                  }}
                >
                  <Text size={13} weight={700} tone={on ? "text" : "muted"} numberOfLines={1}>
                    {t(`subs.${tab}.${s}` as "subs.delivery.zones")}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}
