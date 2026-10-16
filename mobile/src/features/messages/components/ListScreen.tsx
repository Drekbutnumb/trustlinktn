import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  Button,
  EmptyState,
  FadeIn,
  Header,
  Icon,
  OwnWords,
  SearchField,
  Skeleton,
  Text,
  useReveal,
} from "@/components/ui";
import { useGuideAnchor, type GuideAnchorProps } from "@/features/guide";
import { useCounters, useMe } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { dashboardHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { listConversations, type ConversationPage, type ConversationRow } from "../api";
import { LIST_POLL_MS, SEARCH_DEBOUNCE_MS } from "../data";
import { partySeed, whenOf } from "../logic";
import { FILTERS, type Filter } from "../web/data";
import { otherName, railOf, withMore } from "../web/rules";
import { MiniRail, PartyBadge, SignedOut, Thumb } from "./parts";

/**
 * "Messages" on the phone (drawing messages-desktop, the list column; website `MessagesScreen` +
 * `ConversationList`): conversations exist only around a product (a question) or an order. The
 * head says what conversations are for and how they stand (unread, for a store those to answer, or
 * "tout est lu"), a search, the filters with their counts, one row per conversation (its kind in
 * plain words; the red edge and count only when unread). Pull to refresh, older rows at
 * the end ("Voir plus", kept under the first page), a new look at the first page every 30 s while on
 * screen. A row opens the conversation (`/messages/<id>`).
 */
export function MessagesListScreen() {
  const { me, isSignedIn, loading } = useMe();
  if (!isSignedIn) return loading ? <Loading /> : <SignedOut />;
  return <Messages isStore={!!me?.verified_store} />;
}

function Loading() {
  const t = useTheme();
  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={{ flex: 1, backgroundColor: t.colors.bg, padding: 16, gap: 14 }}
    >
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

const emptyCounts = (): ConversationPage["counts"] => ({
  all: 0,
  orders: 0,
  questions: 0,
  unread: 0,
  todo: 0,
});

function Messages({ isStore }: { isStore: boolean }) {
  const t = useTranslations("messages");
  const tCommon = useTranslations("common.actions");
  const app = useTranslations("app.messages");
  const theme = useTheme();
  const { reload: reloadCounters } = useCounters();
  // the guide "Premiers pas" lights the first conversation up (or the empty state)
  const anchor = useGuideAnchor("messages");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<ConversationPage | null>(null);
  // the first rows fade in as they replace the skeletons (the motion language)
  const fresh = useReveal(page !== null);
  const [tick, setTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  // "Voir plus": the older conversations, page by page, kept under the first page that the 30 s
  // look refreshes (a new filter or search starts again from the first page)
  const listKey = `${filter}|${query}`;
  const [more, setMore] = useState<{
    key: string;
    items: ConversationRow[];
    cursor: string | null;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const firstFocus = useRef(true);

  // the search waits a little after the last letter (website: 250 ms)
  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), q ? SEARCH_DEBOUNCE_MS : 0);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    const c = new AbortController();
    listConversations({ filter, q: query }, c.signal).then(
      (p) => setPage(p),
      () => {
        if (!c.signal.aborted)
          setPage((p) => p ?? { items: [], next_cursor: null, counts: emptyCounts() });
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
        if (AppState.currentState === "active") setTick((n) => n + 1);
      }, LIST_POLL_MS);
      return () => clearInterval(id);
    }, []),
  );

  const refresh = async () => {
    setRefreshing(true);
    try {
      const p = await listConversations({ filter, q: query });
      // pulled down: the list starts again from its first page
      setMore(null);
      setPage(p);
      void reloadCounters().catch(() => undefined);
    } catch {
      // keeps the rows it has
    } finally {
      setRefreshing(false);
    }
  };

  const extra = more?.key === listKey ? more : null;
  const cursor = extra ? extra.cursor : (page?.next_cursor ?? null);
  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await listConversations({ filter, q: query, cursor });
      setMore({
        key: listKey,
        items: [...(extra?.items ?? []), ...next.items],
        cursor: next.next_cursor,
      });
    } catch {
      // the button stays: one more tap (or scroll) tries again
    } finally {
      setLoadingMore(false);
    }
  };

  const items = withMore(page?.items ?? [], extra?.items ?? []);
  const counts = (page?.counts ?? emptyCounts()) as Record<string, number>;
  const unread = page?.counts.unread ?? 0;
  const todo = page?.counts.todo ?? 0;
  const nothingYet = page !== null && items.length === 0 && !query && filter === "all";

  const header = (
    <View style={{ gap: 12, paddingBottom: 10 }}>
      <Header
        back
        backRound
        backLabel={t("back")}
        backTestID="messages-back"
        fallback="/(tabs)/profile"
        lead={<Icon name="chat" size={22} tone="muted" />}
        title={t("title")}
      />
      {/* what conversations are for, then how they stand: unread ones (red, as their badges), the
          ones a store has to answer, or "tout est lu" */}
      <Text size={13} tone="muted" testID="messages-heads">
        {/* the sentence loses its full stop when the state follows it ("… commande · tout est lu") */}
        {page ? t("sub").replace(/[.。]s*$/, "") : t("sub")}
        {page ? (
          <>
            {" · "}
            {unread ? (
              <Text size={13} weight={700} tone="redText">
                {t("heads.unread", { n: unread })}
              </Text>
            ) : (
              t("heads.allRead")
            )}
            {isStore && todo ? (
              <>
                {" · "}
                <Text size={13} weight={700}>
                  {t("heads.todo", { n: todo })}
                </Text>
              </>
            ) : null}
          </>
        ) : null}
      </Text>
      <SearchField
        testID="messages-search"
        value={q}
        onChangeText={setQ}
        placeholder={app(isStore ? "searchShort.store" : "searchShort.buyer")}
        accessibilityLabel={t("searchAria")}
        clearLabel={tCommon("close")}
      />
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
              aria-selected={on}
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
    <SafeAreaView
      edges={["top", "bottom"]}
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      testID="messages"
    >
      <FlatList
        data={items}
        keyExtractor={(c) => c.id}
        renderItem={({ item, index }) => {
          const row = <Row c={item} onOpen={() => router.push(`/messages/${item.id}` as Href)} />;
          return (
            <FadeIn active={fresh}>{index === 0 ? <View {...anchor}>{row}</View> : row}</FadeIn>
          );
        }}
        ListHeaderComponent={<View style={{ paddingHorizontal: 16, paddingTop: 8 }}>{header}</View>}
        ListEmptyComponent={
          page === null ? (
            <View style={{ paddingHorizontal: 16 }}>
              <SkeletonRows />
            </View>
          ) : nothingYet ? (
            <NoConversation isStore={isStore} anchor={anchor} />
          ) : (
            <Text size={13.5} tone="muted" style={{ paddingHorizontal: 18, paddingVertical: 26 }}>
              {t(query || filter !== "all" ? "noRows" : "noRowsYet")}
            </Text>
          )
        }
        ListFooterComponent={
          cursor && items.length ? (
            <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
              <Button
                testID="conversations-more"
                variant="outline"
                block
                label={t("more")}
                loading={loadingMore}
                disabled={loadingMore}
                onPress={() => void loadMore()}
              />
            </View>
          ) : null
        }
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
  // "Vous : " then the words in their own direction (a photo says so in the app's words)
  const lastWho = last && mine ? t("you").trim() : null;
  const lastWords = last ? last.text || t("photo") : "";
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
      {c.unread ? (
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
            backgroundColor: theme.colors.red,
          }}
        />
      ) : null}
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
        <Text size={12} tone="muted" numberOfLines={1} testID="conversation-kind">
          {order
            ? t("kind.order", { ref: order.reference, name: what })
            : t("kind.question", { name: what })}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {lastWho ? (
            <Text size={13} weight={c.unread ? 700 : 400} tone={c.unread ? "text" : "muted"}>
              {lastWho}
            </Text>
          ) : null}
          <OwnWords
            size={13}
            weight={c.unread ? 700 : 400}
            tone={c.unread ? "text" : "muted"}
            words={lastWords}
          />
        </View>
        {order || c.to_answer ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 5 }}>
            {order ? <MiniRail step={step} /> : null}
            {c.to_answer ? (
              <View
                style={{
                  paddingHorizontal: 6,
                  borderRadius: theme.radii.xs,
                  borderWidth: 1,
                  borderColor: theme.colors.lineHi,
                }}
              >
                <Text
                  face="mono"
                  size={9.5}
                  weight={700}
                  tone="textSoft"
                  style={{ letterSpacing: 0.8, textTransform: "uppercase" }}
                >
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
function NoConversation({ isStore, anchor }: { isStore: boolean; anchor: GuideAnchorProps }) {
  const t = useTranslations("messages");
  return (
    <View {...anchor} testID="messages-empty">
      <EmptyState
        icon="chat"
        title={t("none.k")}
        text={t(isStore ? "none.vStore" : "none.vBuyer")}
        action={
          <Button
            label={t(isStore ? "none.goStore" : "none.goBuyer")}
            onPress={() =>
              router.push((isStore ? dashboardHref("products") : ROUTES.market) as Href)
            }
          />
        }
      />
    </View>
  );
}
