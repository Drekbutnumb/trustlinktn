import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";

import { Button, EmptyState, Icon, Screen, Text, Title } from "@/components/ui";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  useCounters,
  useMe,
} from "@/lib/api";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { markRead, notificationRows, viewOf, type NotificationRow, type NotificationView } from "../notifications";
import { agoOf } from "../web/rules";
import { tap } from "./parts";

/** How many notifications a page asks for (the list goes on as the reader scrolls). */
const PAGE = 20;

type ListState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; items: NotificationView[]; next: string | null };

/** The newest page of notifications, as the list shows it. */
async function firstPage(signal?: AbortSignal): Promise<ListState> {
  const page = await listNotifications(PAGE, { signal });
  return { status: "ready", items: page.items.map(viewOf), next: page.next_cursor ?? null };
}

/**
 * Every notification (the website's "Voir toutes les notifications" under the bell): grouped
 * AUJOURD'HUI / HIER / PLUS TÔT, one neutral sentence per kind, a red dot when unread. A tap marks
 * it read and opens its page; "Tout marquer comme lu" in the title row; pull to refresh; the next
 * page on reaching the end.
 */
export function NotificationsScreen() {
  const t = useTranslations("shell.bell");
  const tApp = useTranslations("app.home");
  const tGuest = useTranslations("shell.guest");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const { isSignedIn, loading: meLoading } = useMe();
  const { reload: reloadCounters } = useCounters();
  const [list, setList] = useState<ListState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  const [now, setNow] = useState(() => new Date());

  // the first page, each time the screen opens (and on "Réessayer")
  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    firstPage(controller.signal).then(
      (state) => {
        setList(state);
        setNow(new Date());
      },
      () => {
        if (!controller.signal.aborted) setList({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [isSignedIn, attempt]);

  const retry = () => {
    setList({ status: "loading" });
    setAttempt((n) => n + 1);
  };

  /** Pull to refresh: the first page again, the list kept on screen meanwhile. */
  const refresh = useCallback(async () => {
    try {
      const state = await firstPage();
      setList(state);
      setNow(new Date());
    } catch {
      // keeps what is on screen
    }
  }, []);

  const loadMore = async () => {
    if (list.status !== "ready" || !list.next || more) return;
    setMore(true);
    try {
      const page = await listNotifications(PAGE, { cursor: list.next });
      setList((prev) =>
        prev.status === "ready"
          ? { status: "ready", items: [...prev.items, ...page.items.map(viewOf)], next: page.next_cursor ?? null }
          : prev,
      );
    } catch {
      // the next scroll to the end tries again
    } finally {
      setMore(false);
    }
  };

  const readOne = async (item: NotificationView) => {
    tap();
    if (!item.read) {
      setList((prev) => (prev.status === "ready" ? { ...prev, items: markRead(prev.items, [item.id]) } : prev));
      try {
        await markNotificationRead(item.id);
        void reloadCounters();
      } catch {
        // stays unread on the server; the next load shows it again
      }
    }
    if (item.href) router.push(item.href as Href);
  };

  const readAll = async () => {
    tap();
    try {
      await markAllNotificationsRead();
      setList((prev) => (prev.status === "ready" ? { ...prev, items: markRead(prev.items, "all") } : prev));
      void reloadCounters();
    } catch {
      // the red dots stay: the reader can try again
    }
  };

  const rows = useMemo(() => (list.status === "ready" ? notificationRows(list.items, now) : []), [list, now]);
  const anyUnread = list.status === "ready" && list.items.some((n) => !n.read);

  const head = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingBottom: 6, paddingHorizontal: 16 }}>
      <Pressable
        testID="notifications-back"
        accessibilityRole="button"
        accessibilityLabel={tApp("back")}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home" as Href))}
        hitSlop={6}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          marginStart: -10,
          borderRadius: theme.radii.md,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={20} />
      </Pressable>
      <Title size={24} style={{ flex: 1 }} accessibilityRole="header">
        {t("title")}
      </Title>
      {anyUnread ? (
        <Pressable
          testID="notifications-read-all"
          accessibilityRole="button"
          onPress={() => void readAll()}
          style={{ minHeight: 44, justifyContent: "center", paddingStart: 6 }}
        >
          <Text size={13} weight={600} tone="muted">
            {t("markAll")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  if (!isSignedIn) {
    return (
      <Screen edges={["top", "bottom"]} testID="notifications-screen">
        {head}
        {meLoading ? null : (
          <EmptyState
            icon="bell"
            title={t("title")}
            text={tApp("notificationsGuest")}
            action={<Button label={tGuest("signIn")} onPress={() => router.push(ROUTES.signIn as Href)} />}
          />
        )}
      </Screen>
    );
  }

  return (
    <Screen scroll={false} edges={["top", "bottom"]} contentStyle={{ paddingBottom: 0, paddingHorizontal: 0, gap: 0 }} testID="notifications-screen">
      {head}
      <FlatList<NotificationRow>
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 32 }}
        data={rows}
        keyExtractor={(row) => row.key}
        renderItem={({ item }) =>
          item.type === "group" ? (
            <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, borderTopWidth: 1, borderTopColor: theme.colors.line2 }}>
              <Text caps size={10.5} weight={600} tone="faint">
                {t(`groups.${item.group}`)}
              </Text>
            </View>
          ) : (
            <Row item={item.item} now={now} onOpen={() => void readOne(item.item)} />
          )
        }
        ListEmptyComponent={
          list.status === "loading" ? (
            <View style={{ paddingVertical: 32 }}>
              <ActivityIndicator color={theme.colors.muted} accessibilityLabel={t("title")} />
            </View>
          ) : list.status === "error" ? (
            <View style={{ paddingHorizontal: 16, paddingVertical: 20, gap: 10, alignItems: "flex-start" }}>
              <Text size={13.5} tone="muted">
                {t("error")}
              </Text>
              <Button label={t("retry")} variant="secondary" size="sm" onPress={retry} />
            </View>
          ) : (
            <EmptyState icon="bell" title={t("empty")} />
          )
        }
        ListFooterComponent={more ? <ActivityIndicator color={theme.colors.red} style={{ paddingVertical: 16 }} /> : null}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([refresh(), reloadCounters().catch(() => null)]);
              setRefreshing(false);
            }}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
      />
    </Screen>
  );
}

/** One notification: its icon, its sentence, when, and a red dot while unread. */
function Row({ item, now, onOpen }: { item: NotificationView; now: Date; onOpen: () => void }) {
  const t = useTranslations("shell.notifications");
  const bell = useTranslations("shell.bell");
  const ago = useTranslations("home.card.ago");
  const format = useFormatter();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  let when: string;
  try {
    when = format.relativeTime(item.createdAt, now);
  } catch {
    // a phone without relative time formatting: the feed's own "il y a…" words
    const a = agoOf(item.createdAt.toISOString(), now);
    when =
      a.key === "date"
        ? format.dateTime(a.values.date, { day: "2-digit", month: "2-digit" })
        : a.key === "minutes" || a.key === "hours"
          ? ago(a.key, a.values)
          : ago(a.key);
  }
  return (
    <Pressable
      testID={`notification-${item.id}`}
      accessibilityRole={item.href ? "link" : "button"}
      accessibilityState={{ selected: !item.read }}
      onPress={onOpen}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 64,
        paddingHorizontal: 16,
        paddingVertical: 10,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: theme.colors.line2,
          backgroundColor: theme.colors.input,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={item.icon} size={16} tone="muted" strokeWidth={2.2} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={14} weight={item.read ? 500 : 600} tone={item.read ? "muted" : "text"} lineHeight={20}>
          {t(item.key)}
        </Text>
        <Text face="mono" size={11.5} tone="faint">
          {when}
        </Text>
      </View>
      {item.read ? null : (
        <View
          accessibilityLabel={bell("unread")}
          style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: theme.colors.red }}
        />
      )}
      {item.href ? (
        <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
          <Icon name="chevronRight" size={15} tone="faint" />
        </View>
      ) : null}
    </Pressable>
  );
}
