import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";

import {
  Button,
  EmptyState,
  FadeIn,
  Header,
  Icon,
  Screen,
  tap,
  Text,
  useReveal,
} from "@/components/ui";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  useCounters,
  useMe,
} from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { ROUTES, settingsHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  markRead,
  NOTIFICATIONS_PAGE,
  notificationRows,
  todayAgo,
  unreadOf,
  viewOf,
  type DayGroup,
  type NotificationRow,
  type NotificationView,
} from "../notifications";

type ListState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; items: NotificationView[]; next: string | null };

/** The newest page of notifications, as the list shows it. */
async function firstPage(signal?: AbortSignal): Promise<ListState> {
  const page = await listNotifications(NOTIFICATIONS_PAGE, { signal });
  return { status: "ready", items: page.items.map(viewOf), next: page.next_cursor ?? null };
}

/**
 * Every notification (the website's `/notifications`: the bell's rows grouped by Tunisian day,
 * newest first; the e-mails' and the phone notices' link). Today and yesterday by name, older days
 * by their date; a red dot while unread. A tap marks it read and opens what it is about; "Tout
 * marquer comme lu" in the title row; "Choisir ce que je reçois" opens Paramètres > Notifications;
 * pull to refresh; the next page on reaching the end. Only she sees it.
 */
export function NotificationsScreen() {
  const t = useTranslations("shell.notificationsPage");
  const own = useTranslations("app.notificationsPage");
  const tGuest = useTranslations("shell.guest");
  const theme = useTheme();
  const { isSignedIn, loading: meLoading } = useMe();
  const { counters, reload: reloadCounters } = useCounters();
  const [list, setList] = useState<ListState>({ status: "loading" });
  // the first rows fade in as they replace the waiting (the motion language)
  const fresh = useReveal(list.status !== "loading");
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState<"idle" | "loading" | "error">("idle");
  const [readAllFailed, setReadAllFailed] = useState(false);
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
      setMore("idle");
      setNow(new Date());
    } catch {
      // keeps what is on screen
    }
  }, []);

  const loadMore = async () => {
    if (list.status !== "ready" || !list.next || more === "loading") return;
    setMore("loading");
    try {
      const page = await listNotifications(NOTIFICATIONS_PAGE, { cursor: list.next });
      setList((prev) =>
        prev.status === "ready"
          ? {
              status: "ready",
              items: [
                ...prev.items,
                ...page.items.map(viewOf).filter((n) => !prev.items.some((o) => o.id === n.id)),
              ],
              next: page.next_cursor ?? null,
            }
          : prev,
      );
      setMore("idle");
    } catch {
      setMore("error");
    }
  };

  const readOne = async (item: NotificationView) => {
    tap();
    if (!item.read) {
      setList((prev) =>
        prev.status === "ready" ? { ...prev, items: markRead(prev.items, [item.id]) } : prev,
      );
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
    setReadAllFailed(false);
    try {
      await markAllNotificationsRead();
      setList((prev) =>
        prev.status === "ready" ? { ...prev, items: markRead(prev.items, "all") } : prev,
      );
      void reloadCounters();
    } catch {
      setReadAllFailed(true);
    }
  };

  const rows = useMemo(
    () => (list.status === "ready" ? notificationRows(list.items, now) : []),
    [list, now],
  );
  const items = list.status === "ready" ? list.items : [];
  const anyUnread = items.some((n) => !n.read);
  const unread = unreadOf(items, counters?.notifications_unread);

  const head = (
    <Header
      back
      backLabel={own("back")}
      backTestID="notifications-back"
      fallback="/(tabs)/home"
      title={t("title")}
      titleSize={24}
      style={{ paddingBottom: 6, paddingHorizontal: 16 }}
    />
  );

  if (!isSignedIn) {
    return (
      <Screen edges={["top", "bottom"]} testID="notifications-screen">
        {head}
        {meLoading ? null : (
          <EmptyState
            icon="bell"
            title={t("title")}
            text={own("guest")}
            action={
              <Button label={tGuest("signIn")} onPress={() => router.push(ROUTES.signIn as Href)} />
            }
          />
        )}
      </Screen>
    );
  }

  /** What she has not read yet, and where she chooses what she receives. */
  const summary = (
    <View style={{ paddingHorizontal: 16, paddingBottom: 4, gap: 8 }}>
      {list.status === "ready" ? (
        <Text size={13.5} tone="muted" accessibilityLiveRegion="polite">
          {unread > 0 ? t("unread", { count: unread }) : t("allRead")}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {anyUnread ? (
          <Button
            testID="notifications-read-all"
            label={t("markAll")}
            icon="check"
            variant="subtle"
            size="sm"
            haptic={false}
            onPress={() => void readAll()}
          />
        ) : null}
        <Button
          testID="notifications-choose"
          label={t("choose")}
          icon="sliders"
          variant="ghost"
          size="sm"
          haptic={false}
          onPress={() => router.push(settingsHref("notifications") as Href)}
        />
      </View>
      {readAllFailed ? (
        <Text size={13} tone="redText" accessibilityRole="alert">
          {t("markAllError")}
        </Text>
      ) : null}
    </View>
  );

  const footer =
    list.status !== "ready" || items.length === 0 ? null : more === "loading" ? (
      <ActivityIndicator
        color={theme.colors.red}
        style={{ paddingVertical: 16 }}
        accessibilityLabel={t("loading")}
      />
    ) : more === "error" ? (
      <View
        style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 8, alignItems: "flex-start" }}
      >
        <Text size={13} tone="muted">
          {t("moreError")}
        </Text>
        <Button label={t("retry")} variant="outline" size="sm" onPress={() => void loadMore()} />
      </View>
    ) : list.next ? null : (
      <Text size={12.5} tone="faint" align="center" style={{ paddingVertical: 18 }}>
        {t("end")}
      </Text>
    );

  return (
    <Screen
      scroll={false}
      edges={["top", "bottom"]}
      contentStyle={{ paddingBottom: 0, paddingHorizontal: 0, gap: 0 }}
      testID="notifications-screen"
    >
      {head}
      <FlatList<NotificationRow>
        testID="notifications-page"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 32 }}
        data={rows}
        keyExtractor={(row) => row.key}
        ListHeaderComponent={summary}
        renderItem={({ item }) => (
          <FadeIn active={fresh}>
            {item.type === "day" ? (
              <DayHeader group={item.group} at={item.at} />
            ) : (
              <Row
                item={item.item}
                group={item.group}
                first={item.first}
                last={item.last}
                now={now}
                onOpen={() => void readOne(item.item)}
              />
            )}
          </FadeIn>
        )}
        ListEmptyComponent={
          list.status === "loading" ? (
            <View style={{ paddingVertical: 32 }}>
              <ActivityIndicator color={theme.colors.muted} accessibilityLabel={t("loading")} />
            </View>
          ) : list.status === "error" ? (
            <View
              style={{
                paddingHorizontal: 16,
                paddingVertical: 20,
                gap: 10,
                alignItems: "flex-start",
              }}
            >
              <Text size={13.5} tone="muted">
                {t("error")}
              </Text>
              <Button label={t("retry")} variant="outline" size="sm" onPress={retry} />
            </View>
          ) : (
            <EmptyState icon="bell" title={t("empty")} text={t("emptyText")} />
          )
        }
        ListFooterComponent={footer}
        onEndReached={() => {
          if (more !== "error") void loadMore();
        }}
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

/** A Tunisian day: AUJOURD'HUI / HIER by name, an older day by its date (the website's label). */
function DayHeader({ group, at }: { group: DayGroup; at: Date }) {
  const words = useTranslations("shell.bell.groups");
  const format = useFormatter();
  const label =
    group === "earlier"
      ? format.dateTime(at, { weekday: "long", day: "numeric", month: "long" })
      : words(group);
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 }}>
      <Text face="mono" caps size={10.5} weight={600} tone="faint" accessibilityRole="header">
        {label}
      </Text>
    </View>
  );
}

/**
 * One notification: its icon, its sentence, when (today: how long ago; another day: the time),
 * and a red dot while unread. The rows of a day sit in one bordered box.
 */
function Row({
  item,
  group,
  first,
  last,
  now,
  onOpen,
}: {
  item: NotificationView;
  group: DayGroup;
  first: boolean;
  last: boolean;
  now: Date;
  onOpen: () => void;
}) {
  const t = useTranslations("shell.notifications");
  const page = useTranslations("shell.notificationsPage");
  const ago = useTranslations("home.card.ago");
  const format = useFormatter();
  const theme = useTheme();
  let when: string;
  if (group !== "today") {
    when = format.dateTime(item.createdAt, { hour: "2-digit", minute: "2-digit" });
  } else {
    try {
      when = format.relativeTime(item.createdAt, now);
    } catch {
      // a phone without relative time formatting: the feed's own "il y a…" words
      const a = todayAgo(item.createdAt, now);
      when = a.key === "now" ? ago("now") : ago(a.key, a.values);
    }
  }
  const radius = theme.radii.lg;
  return (
    <Pressable
      testID={`notification-${item.id}`}
      accessibilityRole={item.href ? "link" : "button"}
      aria-selected={!item.read}
      onPress={onOpen}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 68,
        marginHorizontal: 16,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderStartWidth: 1,
        borderEndWidth: 1,
        borderTopWidth: 1,
        borderBottomWidth: last ? 1 : 0,
        borderStartColor: theme.colors.line,
        borderEndColor: theme.colors.line,
        borderBottomColor: theme.colors.line,
        borderTopColor: first ? theme.colors.line : theme.colors.line2,
        borderTopStartRadius: first ? radius : 0,
        borderTopEndRadius: first ? radius : 0,
        borderBottomStartRadius: last ? radius : 0,
        borderBottomEndRadius: last ? radius : 0,
        backgroundColor: pressed ? theme.colors.panel2 : theme.colors.panel,
      })}
    >
      <View
        style={{
          width: 34,
          height: 34,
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
        <Text
          size={14}
          weight={item.read ? 500 : 600}
          tone={item.read ? "muted" : "text"}
          lineHeight={20}
        >
          {t(item.key)}
        </Text>
        <Text face="mono" size={11.5} tone="faint">
          {when}
        </Text>
      </View>
      {item.read ? null : (
        <View
          accessibilityLabel={page("unreadOne")}
          style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.red }}
        />
      )}
      {/* the kit's Icon mirrors the chevron in Arabic by itself */}
      {item.href ? <Icon name="chevronRight" size={15} tone="faint" /> : null}
    </Pressable>
  );
}
