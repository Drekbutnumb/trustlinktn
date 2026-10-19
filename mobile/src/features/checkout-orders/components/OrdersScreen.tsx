import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshControl, ScrollView, SectionList, View } from "react-native";

import { useGuideAnchor } from "@/features/guide";
import { ProofsLink } from "@/features/proofs";
import {
  Button,
  EmptyState,
  FadeIn,
  goBack,
  Header,
  Input,
  Kicker,
  Screen,
  Segmented,
  Skeleton,
  Text,
  useReveal,
} from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { OFFLINE_KEYS, withOffline } from "@/lib/offline";
import { OfflineBand } from "@/lib/offline/OfflineBand";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { ORDER_TABS, ORDERS_SEARCH_DEBOUNCE_MS, type OrderTab } from "../data";
import { appendOlder, factChips, isHero, sectionsOf } from "../logic";
import { listMine, mySummary, type MyOrderRow, type MySummary } from "../orders/api";
import { LIST_TABS, ORDERS_PAGE } from "../orders/data";
import { FactChip, OrderLabel } from "./OrderLabel";
import { SignedIn } from "./parts";

export function OrdersScreen() {
  return (
    <SignedIn>
      <Orders />
    </SignedIn>
  );
}

type List = { key: string; rows: MyOrderRow[]; more: boolean; offlineAt: number | null };

function loadList(tab: OrderTab, q: string, signal?: AbortSignal) {
  const run = () => listMine({ tab: LIST_TABS[tab], q, limit: ORDERS_PAGE }, signal);
  return tab === "all" && !q
    ? withOffline(OFFLINE_KEYS.orders, run)
    : run().then((value) => ({ value, offlineAt: null }));
}

function Orders() {
  const t = useTranslations("orders");
  const tActions = useTranslations("common.actions");
  const tMarket = useTranslations("market");
  const theme = useTheme();
  const [tab, setTab] = useState<OrderTab>("all");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [round, setRound] = useState(0);
  const key = `${tab}|${q}|${round}`;
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const anchor = useGuideAnchor("orders");
  const [summary, setSummary] = useState<MySummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const firstFocus = useRef(true);

  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), ORDERS_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    const c = new AbortController();
    loadList(tab, q, c.signal).then(
      ({ value: rows, offlineAt }) => {
        setList({ key, rows, more: !offlineAt && rows.length === ORDERS_PAGE, offlineAt });
        setFailed(false);
      },
      () => {
        if (!c.signal.aborted) setFailed(true);
      },
    );
    return () => c.abort();
  }, [tab, q, key]);

  useEffect(() => {
    const c = new AbortController();
    withOffline(OFFLINE_KEYS.ordersSummary, () => mySummary(c.signal)).then(
      (s) => setSummary(s.value),
      () => undefined,
    );
    return () => c.abort();
  }, [round]);

  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) firstFocus.current = false;
      else setRound((n) => n + 1);
    }, []),
  );

  const reload = useCallback(() => setRound((n) => n + 1), []);
  const refresh = async () => {
    setRefreshing(true);
    try {
      const [loaded, s] = await Promise.all([
        loadList(tab, q),
        withOffline(OFFLINE_KEYS.ordersSummary, () => mySummary()),
      ]);
      const rows = loaded.value;
      setList({
        key,
        rows,
        more: !loaded.offlineAt && rows.length === ORDERS_PAGE,
        offlineAt: loaded.offlineAt,
      });
      setSummary(s.value);
      setFailed(false);
    } catch {
    } finally {
      setRefreshing(false);
    }
  };

  const loadMore = async () => {
    const last = list?.rows[list.rows.length - 1];
    if (!list || !list.more || !last || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await listMine({
        tab: LIST_TABS[tab],
        q,
        before: last.created_at,
        limit: ORDERS_PAGE,
      });
      setList((l) =>
        l && l.key === list.key
          ? {
              key: l.key,
              rows: appendOlder(l.rows, next),
              more: next.length === ORDERS_PAGE,
              offlineAt: l.offlineAt,
            }
          : l,
      );
    } catch {
    } finally {
      setLoadingMore(false);
    }
  };

  const rows = list?.rows ?? null;
  const fresh = useReveal(rows !== null);
  const sections = sectionsOf(rows ?? [], tab);
  const count = (k: OrderTab): number | undefined => (summary ? summary[LIST_TABS[k]] : undefined);

  const header = (
    <View style={{ gap: 12, paddingBottom: 6 }}>
      <Header
        titleSize={24}
        title={t("title")}
        backLabel={t("one.back")}
        back={() => goBack("/profile")}
        below={<ProofsLink />}
      />
      {list?.offlineAt ? <OfflineBand at={list.offlineAt} /> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 8 }}
        testID="orders-facts"
      >
        {factChips(summary).map((c) => (
          <FactChip key={c.key} chip={c} />
        ))}
      </ScrollView>
      <Segmented
        testID="orders-tabs"
        options={ORDER_TABS.map((k) => ({ id: k, label: t(`tabs.${k}`), count: count(k) }))}
        value={tab}
        onChange={setTab}
      />
      <Input
        testID="orders-search"
        value={typed}
        onChangeText={setTyped}
        maxLength={80}
        placeholder={t("searchPh")}
        accessibilityLabel={t("searchPh")}
        returnKeyType="search"
        clearButtonMode="while-editing"
        autoCorrect={false}
      />
    </View>
  );

  return (
    <Screen
      scroll={false}
      contentStyle={{ paddingHorizontal: 0, paddingBottom: 0 }}
      testID="orders"
    >
      <SectionList
        sections={sections}
        keyExtractor={(o) => o.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingTop: 16,
              paddingBottom: 8,
            }}
          >
            <Kicker
              header
              numberOfLines={1}
              tone={section.key === "toYou" ? "redText" : "muted"}
              style={{ flexShrink: 0 }}
            >
              {t(`groups.${section.key}`, { n: section.data.length })}
            </Kicker>
            <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
            <Text size={11.5} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {t(`hint.${section.key}`)}
            </Text>
          </View>
        )}
        renderItem={({ item, index, section }) => {
          const label = (
            <OrderLabel
              o={item}
              group={section.key}
              hero={isHero(sections.indexOf(section), index, section.key)}
              onChanged={reload}
              offline={!!list?.offlineAt}
            />
          );
          return (
            <FadeIn active={fresh}>
              {index === 0 && sections.indexOf(section) === 0 ? (
                <View {...anchor}>{label}</View>
              ) : (
                label
              )}
            </FadeIn>
          );
        }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          list?.more && list.rows.length ? (
            <View style={{ paddingTop: 16 }}>
              <Button
                testID="orders-more"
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
        ListEmptyComponent={
          rows === null ? (
            failed ? (
              <EmptyState
                icon="alert"
                title={t("one.failed")}
                action={
                  <Button
                    style={{ alignSelf: "center" }}
                    label={tActions("retry")}
                    variant="outline"
                    onPress={reload}
                  />
                }
              />
            ) : (
              <View style={{ gap: 12, paddingTop: 12 }}>
                <Skeleton height={220} />
                <Skeleton height={200} />
              </View>
            )
          ) : (
            <View
              {...anchor}
              testID="orders-empty"
              style={{
                marginTop: 12,
                borderWidth: 1,
                borderStyle: "dashed",
                borderColor: theme.colors.line,
                borderRadius: theme.radii.lg,
              }}
            >
              <EmptyState
                icon="orders"
                title={t("empty.title")}
                text={t("empty.text")}
                action={
                  <Button
                    style={{ alignSelf: "center" }}
                    label={tMarket("pageTitle")}
                    variant="outline"
                    icon="bag"
                    onPress={() => router.push(ROUTES.market as Href)}
                  />
                }
              />
            </View>
          )
        }
      />
    </Screen>
  );
}
