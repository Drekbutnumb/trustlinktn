import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, EmptyState, Icon, Skeleton, Text, Title } from "@/components/ui";
import { useCounters, useMe } from "@/lib/api";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { dashboardHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { listConversations, type ConversationPage, type ConversationRow } from "../api";
import { LIST_POLL_MS, SEARCH_DEBOUNCE_MS } from "../data";
import { kindTone, partySeed, whenOf } from "../logic";
import { FILTERS, type Filter } from "../web/data";
import { otherName, railOf } from "../web/rules";
import { goBack, IconButton, MiniRail, PartyBadge, SignedOut, Thumb } from "./parts";

/**
 * "Messages" on the phone (drawing messages-desktop, the list column; website `MessagesScreen` +
 * `ConversationList`): conversations exist only around a product (a question) or an order. The
 * head counts the unread ones (and, for a store, those to answer), a search, the filters with their
 * counts, one row per conversation with its kind as a coloured edge. Pull to refresh, more rows at
 * the end, a new look every 30 s while on screen. A row opens the conversation (`/messages/<id>`).
 */
export function MessagesListScreen() {
  const { me, isSignedIn, loading } = useMe();
  if (!isSignedIn) return loading ? <Loading /> : <SignedOut />;
  return <Messages isStore={!!me?.verified_store} />;
}

function Loading() {
  const t = useTheme();
  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: t.colors.bg, padding: 16, gap: 14 }}>
      <Skeleton height={28} width="45%" />
      <Skeleton height={46} />
      <SkeletonRows />
    </SafeAreaView>
  );
}

function SkeletonRows() {
  return (
    <View style={{ gap: 18, paddingTop: 8 }}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <Skeleton height={42} width={42} radius={12} />
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton height={13} width="50%" />
            <Skeleton height={10} width="70%" />
            <Skeleton height={12} width="85%" />
          </View>
        </View>
      ))}
    </View>
  );
}

const emptyCounts = (): ConversationPage["counts"] => ({ all: 0, orders: 0, questions: 0, unread: 0, todo: 0 });

function Messages({ isStore }: { isStore: boolean }) {
  const t = useTranslations("messages");
  const theme = useTheme();
  const { reload: reloadCounters } = useCounters();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<ConversationPage | null>(null);
  const [tick, setTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  // more pages loaded: the 30 s look stops (it would cut the list back to its first page)
  const paged = useRef(false);
  const firstFocus = useRef(true);

  // the search waits a little after the last letter (website: 250 ms)
  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), q ? SEARCH_DEBOUNCE_MS : 0);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    const c = new AbortController();
    listConversations({ filter, q: query }, c.signal).then(
      (p) => {
        paged.current = false;
        setPage(p);
      },
      () => {
        if (!c.signal.aborted) setPage((p) => p ?? { items: [], next_cursor: null, counts: emptyCounts() });
      },
    );
    return () => c.abort();
  }, [filter, query, tick]);

  // back from a conversation: the list again (read marks, a new last message); then every 30 s
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) firstFocus.current = false;
      else setTick((n) => n + 1);
      const id = setInterval(() => {
        if (AppState.currentState === "active" && !paged.current) setTick((n) => n + 1);
      }, LIST_POLL_MS);
      return () => clearInterval(id);
    }, []),
  );

  const refresh = async () => {
    setRefreshing(true);
    try {
      const p = await listConversations({ filter, q: query });
      paged.current = false;
      setPage(p);
      void reloadCounters().catch(() => undefined);
    } catch {
      // keeps the rows it has
    } finally {
      setRefreshing(false);
    }
  };

  const loadMore = async () => {
    const cursor = page?.next_cursor;
    if (!cursor || more) return;
    setMore(true);
    try {
      const next = await listConversations({ filter, q: query, cursor });
      paged.current = true;
      setPage((p) => {
        if (!p) return next;
        const have = new Set(p.items.map((x) => x.id));
        return { ...next, items: [...p.items, ...next.items.filter((x) => !have.has(x.id))] };
      });
    } catch {
      // the end of the list stays where it is; scrolling again retries
    } finally {
      setMore(false);
    }
  };

  const items = page?.items ?? [];
  const counts = (page?.counts ?? emptyCounts()) as Record<string, number>;
  const unread = page?.counts.unread ?? 0;
  const todo = page?.counts.todo ?? 0;
  const nothingYet = page !== null && items.length === 0 && !query && filter === "all";

  const header = (
    <View style={{ gap: 12, paddingBottom: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <IconButton icon="arrowLeft" flip label={t("back")} onPress={() => goBack()} testID="messages-back" />
        <Icon name="chat" size={22} tone="muted" />
        <Title size={26} style={{ flex: 1 }} accessibilityRole="header">
          {t("title")}
        </Title>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <HeadChip text={unread ? t("heads.unread", { n: unread }) : t("heads.allRead")} tone={unread ? "redText" : "green"} />
        {isStore && todo ? <HeadChip text={t("heads.todo", { n: todo })} tone="warnText" /> : null}
      </View>
      <Text size={13} tone="muted">
        {t("sub")}
      </Text>
      <SearchBox value={q} onChange={setQ} placeholder={t(isStore ? "search.store" : "search.buyer")} label={t("searchAria")} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={t("filtersAria")}
        contentContainerStyle={{ gap: 6 }}
      >
        {FILTERS.filter((f) => f !== "todo" || isStore).map((f) => {
          const on = filter === f;
          return (
            <Pressable
              key={f}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setFilter(f)}
              testID={`messages-filter-${f}`}
              hitSlop={{ top: 6, bottom: 6 }}
              style={{
                height: 34,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 13,
                borderRadius: 17,
                borderWidth: 1,
                borderColor: on ? theme.colors.text : theme.colors.line,
                backgroundColor: on ? theme.colors.text : "transparent",
              }}
            >
              <Text size={13} weight={700} tone={on ? "bg" : "muted"}>
                {t(`filters.${f}`)}
              </Text>
              <Text face="mono" size={10.5} tone={on ? "bg" : "muted"} style={{ opacity: 0.75 }}>
                {counts[f] ?? 0}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: theme.colors.bg }} testID="messages">
      <FlatList
        data={items}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => <Row c={item} onOpen={() => router.push(`/messages/${item.id}` as Href)} />}
        ListHeaderComponent={<View style={{ paddingHorizontal: 16, paddingTop: 8 }}>{header}</View>}
        ListEmptyComponent={
          page === null ? (
            <View style={{ paddingHorizontal: 16 }}>
              <SkeletonRows />
            </View>
          ) : nothingYet ? (
            <NoConversation isStore={isStore} />
          ) : (
            <Text size={13.5} tone="muted" style={{ paddingHorizontal: 18, paddingVertical: 26 }}>
              {t(query || filter !== "all" ? "noRows" : "noRowsYet")}
            </Text>
          )
        }
        ListFooterComponent={more ? <View style={{ padding: 16 }}><Skeleton height={42} /></View> : null}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
        testID="conversation-list"
        accessibilityLabel={t("listAria")}
      />
    </SafeAreaView>
  );
}

function HeadChip({ text, tone }: { text: string; tone: "redText" | "green" | "warnText" }) {
  const t = useTheme();
  return (
    <View
      style={{
        height: 26,
        justifyContent: "center",
        paddingHorizontal: 8,
        borderRadius: t.radii.xs,
        borderWidth: 1,
        borderColor: t.colors.line,
      }}
    >
      <Text size={11.5} weight={700} tone={tone}>
        {text}
      </Text>
    </View>
  );
}

function SearchBox({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
}) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        height: 46,
        paddingHorizontal: 12,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: focused ? t.colors.text : t.colors.lineHi,
        backgroundColor: t.colors.input,
      }}
    >
      <Icon name="search" size={16} tone="muted" />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.colors.faint}
        selectionColor={t.colors.red}
        accessibilityLabel={label}
        returnKeyType="search"
        autoCorrect={false}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        testID="messages-search"
        style={{
          flex: 1,
          height: 44,
          color: t.colors.text,
          fontFamily: fontFamily("sans", 400, rtl),
          fontSize: 14.5,
          textAlign: rtl ? "right" : "left",
        }}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="×" onPress={() => onChange("")} hitSlop={12}>
          <Icon name="close" size={15} tone="muted" />
        </Pressable>
      ) : null}
    </View>
  );
}

function Row({ c, onOpen }: { c: ConversationRow; onOpen: () => void }) {
  const t = useTranslations("messages");
  const theme = useTheme();
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const order = c.about.order;
  const product = c.about.product;
  const name = otherName(c.other) ?? t("buyerAnon");
  const store = c.other.kind === "store";
  const what = order?.lines_summary?.first_name ?? product?.name ?? "";
  const photo = product?.photo?.thumb_url ?? order?.lines_summary?.photo?.thumb_url ?? null;
  const step = order ? railOf(order.status, false) : -1;
  const last = c.last;
  const mine = !!last && last.side === c.side;
  const lastText = last ? `${mine ? t("you") : ""}${last.text || t("photo")}` : "";
  const kc = kindTone(c.kind);
  const seed = store ? partySeed(c.other, c.id) : c.id;
  const when = last ? whenOf(last.at, now) : null;
  const whenText = !when
    ? ""
    : when.kind === "yesterday"
      ? t("yesterday")
      : when.kind === "time"
        ? format.dateTime(when.at, { hour: "2-digit", minute: "2-digit" })
        : when.kind === "weekday"
          ? format.dateTime(when.at, { weekday: "short" })
          : format.dateTime(when.at, { day: "2-digit", month: "2-digit" });
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      testID="conversation-row"
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 76,
        paddingVertical: 12,
        paddingStart: 16,
        paddingEnd: 14,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line2,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          start: 0,
          top: 12,
          bottom: 12,
          width: 3,
          borderTopEndRadius: 3,
          borderBottomEndRadius: 3,
          backgroundColor: theme.colors[kc],
          opacity: c.unread ? 1 : 0.5,
        }}
      />
      <View style={{ width: 46, height: 46 }}>
        <Thumb url={photo} seed={seed} order={!!order} />
        <View style={{ position: "absolute", end: -2, bottom: -2 }}>
          <PartyBadge name={name} store={store} seed={seed} />
        </View>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text size={14.5} weight={700} numberOfLines={1}>
          {name}
        </Text>
        <Text face="mono" size={10.5} weight={600} tone={kc} numberOfLines={1} style={{ letterSpacing: 0.8, textTransform: "uppercase" }}>
          {order ? t("kind.order", { ref: order.reference, name: what }) : t("kind.question", { name: what })}
        </Text>
        <Text size={13} weight={c.unread ? 700 : 400} tone={c.unread ? "text" : "muted"} numberOfLines={1}>
          {lastText}
        </Text>
        {order || c.to_answer ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 5 }}>
            {order ? <MiniRail step={step} /> : null}
            {c.to_answer ? (
              <View style={{ paddingHorizontal: 6, borderRadius: theme.radii.xs, borderWidth: 1, borderColor: theme.colors.warnText }}>
                <Text face="mono" size={9.5} weight={700} tone="warnText" style={{ letterSpacing: 0.8, textTransform: "uppercase" }}>
                  {t("todoChip")}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      <View style={{ alignItems: "flex-end", gap: 7, alignSelf: "flex-start", paddingTop: 2 }}>
        <Text face="mono" size={11} tone="faint">
          {whenText}
        </Text>
        {c.unread ? (
          <View
            accessible
            accessibilityLabel={t("unreadAria", { n: c.unread })}
            style={{
              minWidth: 20,
              height: 20,
              paddingHorizontal: 6,
              borderRadius: 10,
              backgroundColor: theme.colors.red,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text face="mono" size={11} weight={700} tone="onRed" lineHeight={14}>
              {c.unread}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** No conversation yet (website `NoConversation`): how one starts, and where to start one. */
function NoConversation({ isStore }: { isStore: boolean }) {
  const t = useTranslations("messages");
  return (
    <View testID="messages-empty">
      <EmptyState
        icon="chat"
        title={t("none.k")}
        text={t(isStore ? "none.vStore" : "none.vBuyer")}
        action={
          <Button
            label={t(isStore ? "none.goStore" : "none.goBuyer")}
            onPress={() => router.push((isStore ? dashboardHref("products") : ROUTES.market) as Href)}
          />
        }
      />
    </View>
  );
}
