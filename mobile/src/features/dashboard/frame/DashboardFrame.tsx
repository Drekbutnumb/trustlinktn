import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Badge, Button, Card, Icon, Screen, Skeleton, Text } from "@/components/ui";
import { useMe } from "@/lib/api";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { ROUTES, storeHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import { initials, productEditorHref, tabHref, tokenOfVar } from "../logic";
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

/**
 * The frame of every "Ma boutique" tab on the phone (drawing dashboard-desktop, the website's
 * DashboardFrame): the title with the back button and the search, the store chip ("Voir comme un
 * acheteur", "Visite guidée"), "+ Produit" and "+ Commande hors Marché", the nine tabs in their
 * four colour groups with their numbers (a strip that scrolls sideways and stays on top), the tab's
 * job line and its sections, the tour. "Ma boutique" is for a verified store only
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

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshDashboardCounts(), Promise.resolve(onRefresh?.())]);
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const top = (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <BackButton label={tApp("back")} />
        <Text face="display" weight={700} size={24} style={{ flex: 1 }} numberOfLines={1} accessibilityRole="header">
          {tDash("title")}
        </Text>
        <IconButton
          icon="search"
          label={t("searchAria")}
          onPress={() => setSearching(true)}
          testID="dashboard-search-open"
        />
      </View>
      {head ? <StoreChip head={head} /> : <Skeleton height={32} width={220} radius={16} />}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button
          label={t("newProduct")}
          variant="outline"
          size="sm"
          testID="dashboard-new-product"
          onPress={() => router.push(productEditorHref("new") as Href)}
        />
        <Button
          label={t("newOrder")}
          variant="outline"
          size="sm"
          testID="dashboard-new-order"
          onPress={() => router.push(`${tabHref("orders")}?new=1` as Href)}
        />
      </View>
    </View>
  );

  const strip = <TabStrip tab={tab} head={head} tourTab={step !== null ? TOUR[step] : undefined} />;
  const job = <JobLine tab={tab} tint={tint} sub={sub ?? null} onSub={onSub} />;
  const tourBottom = footer ? 84 : 16;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: theme.colors.bg }} testID={testID}>
      {scroll ? (
        <ScrollView
          stickyHeaderIndices={[1]}
          keyboardShouldPersistTaps="handled"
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
      {footer ? (
        <View
          style={{
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderTopWidth: 1,
            borderTopColor: theme.colors.line,
            backgroundColor: theme.colors.paper,
          }}
        >
          {footer}
        </View>
      ) : null}
      {step !== null ? (
        <Tour
          step={step}
          tint={tokenOfVar(TINT_VAR[tabs.find((x) => x.id === TOUR[step])?.tint ?? "red"], "redText")}
          bottom={tourBottom}
        />
      ) : null}
      <StoreSearch open={searching} onClose={() => setSearching(false)} />
    </SafeAreaView>
  );
}

/* ---------------------------------------------------------------- pieces */

function BackButton({ label }: { label: string }) {
  const { rtl } = useAppLocale();
  return (
    <IconButton
      icon={rtl ? "arrowRight" : "arrowLeft"}
      label={label}
      onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile" as Href))}
      testID="dashboard-back"
    />
  );
}

function IconButton({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: "search" | "arrowLeft" | "arrowRight";
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      testID={testID}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: t.colors.line,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? t.colors.panel2 : "transparent",
      })}
    >
      <Icon name={icon} size={18} strokeWidth={2.2} />
    </Pressable>
  );
}

/** "Chic Store ✓ · Résolu à l'amiable", "Voir comme un acheteur", "Visite guidée" (as drawn). */
function StoreChip({ head }: { head: DashHead }) {
  const theme = useTheme();
  const t = useTranslations("shell.dashboard");
  const tiers = useTranslations("tiers");
  const code = head.store.tier;
  const look = tierLook(code as Parameters<typeof tierLook>[0]);
  const dot = look.color.replace(/^--/, "").replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
  return (
    <View style={{ gap: 8 }} testID="dashboard-store">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          maxWidth: "100%",
          gap: 8,
          height: 34,
          paddingStart: 4,
          paddingEnd: 12,
          borderRadius: 17,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.panel,
        }}
      >
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            backgroundColor: theme.colors.panel2,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text face="mono" weight={700} size={10}>
            {initials(head.store.name)}
          </Text>
        </View>
        <Text weight={700} size={13.5} numberOfLines={1} style={{ flexShrink: 1 }}>
          {head.store.name}
        </Text>
        <View accessible accessibilityLabel={t("verified")}>
          <Icon name="verify" size={14} tone="redText" />
        </View>
        <View
          style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors[dot] ?? theme.colors.faint }}
        />
        <Text size={12.5} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
          {tiers(`${code}.label` as "resolved.label")}
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 16 }}>
        {head.store.slug ? (
          <TextLink label={`${t("seeAsBuyer")} ›`} onPress={() => router.push(storeHref(head.store.slug!) as Href)} />
        ) : null}
        <TextLink
          label={t("tour.open")}
          testID="dashboard-tour-open"
          onPress={() => router.replace(`${tabHref("today")}?tour=0` as Href)}
        />
      </View>
    </View>
  );
}

function TextLink({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      hitSlop={10}
      testID={testID}
      style={{ minHeight: 30, justifyContent: "center" }}
    >
      <Text weight={700} size={13.5}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The nine tabs in their colour groups (a thin line between groups), each with its number. */
function TabStrip({ tab, head, tourTab }: { tab: DashTabId; head: DashHead | null; tourTab?: DashTabId }) {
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
                strip.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 40), animated: false });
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
                accessibilityState={{ selected: on }}
                accessibilityHint={toured ? tApp("tourOn") : undefined}
                testID={`dashboard-tab-${x.id}`}
                onPress={() => {
                  if (Platform.OS !== "web") void Haptics.selectionAsync();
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
                <Text size={13.5} weight={on ? 700 : 600} tone={on ? "text" : "muted"} numberOfLines={1}>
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
        <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 7, backgroundColor: theme.colors[tint] }} />
        <Text size={14} tone="muted" style={{ flex: 1 }}>
          <Text size={14} weight={700}>
            {t(`jobs.${tab}.title`)}
          </Text>{" "}
          {t(`jobs.${tab}.text`)}
        </Text>
      </View>
      {subs.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t("subsAria")}>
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
                  accessibilityState={{ selected: on }}
                  testID={`dashboard-sub-${s}`}
                  onPress={() => {
                    if (on) return;
                    if (href) router.replace(href as Href);
                    else onSub?.(s);
                  }}
                  style={{
                    height: 36,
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
