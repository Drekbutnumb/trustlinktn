import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, SectionList, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  goBack,
  Header,
  Icon,
  Input,
  Kicker,
  Screen,
  Segmented,
  Skeleton,
  Text,
} from "@/components/ui";
import { ApiError, useCounters } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { orderHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { ORDER_FACTS, ORDER_TABS, ORDERS_SEARCH_DEBOUNCE_MS, type OrderTab } from "../data";
import { appendOlder, likeOf, sectionsOf } from "../logic";
import {
  confirmMine,
  listMine,
  mySummary,
  received,
  type MyOrderRow,
  type MySummary,
} from "../orders/api";
import { LIST_TABS, ORDERS_PAGE } from "../orders/data";
import { owes, sentenceOf, type Group } from "../orders/rules";
import { DayStub, RouteDots, SignedIn } from "./parts";

/**
 * "Mes commandes" (docs/design/orders-desktop.dc.html, view list; build map ORD-7), on the phone: the
 * four facts, the tabs, a search, the orders grouped (à vous, en route, terminées) as parcel labels in
 * one column (one plain sentence, the route line, the day, the amount for the delivery person), a
 * "reçu" answer or "Confirmer ma commande" right on the label, pull to refresh. The facts and the
 * counts are the API's (`/me/orders/summary`), the tab and the search are asked of the API, the older
 * orders come at the end of the list (`before=`).
 */
export function OrdersScreen() {
  return (
    <SignedIn>
      <Orders />
    </SignedIn>
  );
}

type List = { key: string; rows: MyOrderRow[]; more: boolean };

function Orders() {
  const t = useTranslations("orders");
  const tActions = useTranslations("common.actions");
  const tMarket = useTranslations("market");
  const locale = useLocale();
  const theme = useTheme();
  const [tab, setTab] = useState<OrderTab>("all");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [round, setRound] = useState(0);
  const key = `${tab}|${q}|${round}`;
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [summary, setSummary] = useState<MySummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const firstFocus = useRef(true);

  // the search follows what is typed, after a short pause
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), ORDERS_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  // the first page of the tab and the search (a new one starts again from the top)
  useEffect(() => {
    const c = new AbortController();
    listMine({ tab: LIST_TABS[tab], q, limit: ORDERS_PAGE }, c.signal).then(
      (rows) => {
        setList({ key, rows, more: rows.length === ORDERS_PAGE });
        setFailed(false);
      },
      () => {
        // the rows already shown stay; with none, the screen says it failed
        if (!c.signal.aborted) setFailed(true);
      },
    );
    return () => c.abort();
  }, [tab, q, key]);

  useEffect(() => {
    const c = new AbortController();
    mySummary(c.signal).then(setSummary, () => undefined);
    return () => c.abort();
  }, [round]);

  // Back from one order (an answer given there): the list and the facts read the states again.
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
      const [rows, s] = await Promise.all([
        listMine({ tab: LIST_TABS[tab], q, limit: ORDERS_PAGE }),
        mySummary(),
      ]);
      setList({ key, rows, more: rows.length === ORDERS_PAGE });
      setSummary(s);
      setFailed(false);
    } catch {
      // keeps the rows it has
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
          ? { key: l.key, rows: appendOlder(l.rows, next), more: next.length === ORDERS_PAGE }
          : l,
      );
    } catch {
      // the button stays: one more tap tries again
    } finally {
      setLoadingMore(false);
    }
  };

  const rows = list?.rows ?? null;
  const sections = sectionsOf(rows ?? [], tab);
  const count = (k: OrderTab): number | undefined =>
    summary ? summary[LIST_TABS[k]] : undefined;
  const facts: Record<(typeof ORDER_FACTS)[number], string> = {
    toYou: summary ? String(summary.to_do) : "—",
    onTheWay: summary ? String(summary.on_the_way) : "—",
    cash: summary ? `${formatDinars(summary.to_pay_on_delivery, locale)} ${t("dt")}` : "—",
    done: summary ? String(summary.done) : "—",
  };

  const header = (
    <View style={{ gap: 14, paddingBottom: 6 }}>
      <Header
        titleSize={24}
        title={t("title")}
        backLabel={t("one.back")}
        back={() => goBack("/profile")}
      />
      <Card padded={false} testID="orders-facts">
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {ORDER_FACTS.map((k, i) => (
            <View
              key={k}
              style={{
                width: "50%",
                paddingHorizontal: 14,
                paddingVertical: 12,
                borderColor: theme.colors.line,
                borderTopWidth: i > 1 ? 1 : 0,
                borderStartWidth: i % 2 === 1 ? 1 : 0,
                gap: 2,
              }}
            >
              <Text caps size={10.5} tone="muted">
                {t(`facts.${k}.k`)}
              </Text>
              <Text
                testID={`fact-${k}`}
                face="display"
                weight={700}
                size={22}
                tone={k === "toYou" && summary && summary.to_do > 0 ? "redText" : "text"}
              >
                {facts[k]}
              </Text>
              <Text size={11.5} tone="muted">
                {t(`facts.${k}.text`)}
              </Text>
            </View>
          ))}
        </View>
      </Card>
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
            <Kicker header tone={section.key === "toYou" ? "redText" : "muted"}>
              {t(`groups.${section.key}`, { n: section.data.length })}
            </Kicker>
            <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
            <Text size={11.5} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {t(`hint.${section.key}`)}
            </Text>
          </View>
        )}
        renderItem={({ item, section }) => (
          <OrderLabel o={item} group={section.key} onChanged={reload} />
        )}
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
                <Skeleton height={190} />
                <Skeleton height={190} />
              </View>
            )
          ) : (
            <View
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

/** One order as a parcel label (biggest for "à vous", one calm line when finished). */
function OrderLabel({
  o,
  group,
  onChanged,
}: {
  o: MyOrderRow;
  group: Group;
  onChanged: () => void;
}) {
  const t = useTranslations("orders");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const counters = useCounters();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const like = likeOf(o);
  const sentence = sentenceOf(like);
  const open = () => router.push(orderHref(o.id) as Href);
  const status = o.last_event
    ? ((o.status_name as Record<string, string> | null)?.[locale] ?? null)
    : null;

  if (group === "done")
    return (
      <Card
        padded={false}
        onPress={open}
        testID="order-row"
        accessibilityLabel={`${o.lines_summary?.first_name ?? o.reference}, ${t(`sentence.${sentence}`)}`}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 10,
            minHeight: 56,
          }}
        >
          <ProductPhoto
            url={o.lines_summary?.photo?.thumb_url}
            seed={o.id}
            category={null}
            size={36}
            radius={theme.radii.sm}
          />
          <View style={{ flex: 1 }}>
            <Text weight={700} size={13.5} numberOfLines={1}>
              {o.lines_summary?.first_name ?? o.reference}
            </Text>
            <Text size={12.5} tone="muted" numberOfLines={1}>
              {o.store?.name} · {t(`sentence.${sentence}`)}
            </Text>
          </View>
          <Text face="mono" size={12.5}>
            {formatDinars(o.total, locale)} {t("dt")}
          </Text>
        </View>
      </Card>
    );

  const answerReceived = async () => {
    setBusy(true);
    await received(o.id).catch(() => undefined);
    counters.reload().catch(() => undefined);
    setBusy(false);
    onChanged();
  };
  // "Confirmer ma commande": an order a store typed for this number
  const confirm = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await confirmMine(o.id);
      counters.reload().catch(() => undefined);
      onChanged();
    } catch (e) {
      setFailed(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("quick.failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const count = o.lines_summary?.count ?? 1;

  return (
    <Card padded={false} accent={group === "toYou" ? "red" : undefined} testID="order-row">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${o.store?.name ?? ""}, ${t(`sentence.${sentence}`)}`}
        onPress={open}
        style={({ pressed }) => ({
          padding: 14,
          gap: 12,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <View style={{ flexDirection: "row", gap: 12 }}>
          <ProductPhoto
            url={o.lines_summary?.photo?.thumb_url}
            seed={o.id}
            category={null}
            size={64}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text face="mono" size={11} tone="muted" numberOfLines={2}>
              <Text size={12.5} weight={700}>
                {o.store?.name}
              </Text>
              {` · ${o.reference} · `}
              {t("placedOn", {
                date: format.dateTime(new Date(o.created_at), {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            </Text>
            <Text face="display" weight={700} size={17}>
              {t(`sentence.${sentence}`)}
            </Text>
            <Text size={12.5} tone="muted" numberOfLines={1}>
              {o.lines_summary?.first_name}
              {count > 1 ? ` + ${count - 1}` : ""}
            </Text>
          </View>
        </View>
        <RouteDots order={like} />
      </Pressable>

      <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
        {o.last_message ? (
          <Pressable
            testID="order-last-message"
            accessibilityRole="button"
            onPress={open}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minHeight: 44,
              paddingHorizontal: 12,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Icon name="chat" size={14} tone="muted" />
            <Text size={12.5} numberOfLines={1} style={{ flex: 1 }}>
              <Text size={12.5} tone="muted">
                {o.last_message.mine ? t("lastMine") : t("lastTheirs")}
              </Text>{" "}
              {o.last_message.preview}
            </Text>
            <Badge count={o.unread} hot />
          </Pressable>
        ) : null}

        {o.last_event && status && ["shipped", "delivered"].includes(o.status) ? (
          <View
            testID="order-track"
            style={{
              flexDirection: "row",
              gap: 8,
              padding: 10,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
            }}
          >
            <Icon name="truck" size={14} tone="muted" />
            <View style={{ flex: 1 }}>
              <Text caps size={10} tone="muted">
                {t("track")}
              </Text>
              <Text weight={700} size={13}>
                {status}
              </Text>
              <Text face="mono" size={11} tone="muted">
                {format.dateTime(new Date(o.last_event.at), {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {o.delivery_company ? ` · ${o.delivery_company}` : ""}
              </Text>
            </View>
          </View>
        ) : null}

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            gap: 12,
            paddingTop: 10,
            borderTopWidth: 1,
            borderStyle: "dashed",
            borderTopColor: theme.colors.lineHi,
          }}
        >
          <View style={{ flex: 1 }}>
            <DayStub
              iso={o.expected_on}
              label={t(`stub.${sentence === "delivered" ? "delivered" : "expected"}`)}
            />
          </View>
          <View style={{ alignItems: "flex-end", gap: 4 }}>
            <Text caps size={10} tone="muted">
              {t("toCourier")}
            </Text>
            <PriceTag
              amount={formatDinars(o.total, locale)}
              unit={t("dt")}
              size="sm"
              style={{ alignSelf: "flex-end" }}
            />
            {o.tracking_number ? (
              <Text face="mono" size={11} tone="muted">
                {o.tracking_number}
              </Text>
            ) : null}
          </View>
        </View>

        {o.next_action === "confirm" ? (
          <>
            <Text size={12.5} tone="muted">
              {t("quick.confirmNote")}
            </Text>
            <Button
              testID="quick-confirm"
              label={t("quick.confirm")}
              loading={busy}
              disabled={busy}
              onPress={() => void confirm()}
              block
            />
          </>
        ) : o.next_action === "answer_received" ? (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              testID="quick-received"
              label={t("quick.yes")}
              loading={busy}
              disabled={busy}
              onPress={() => void answerReceived()}
              style={{ flex: 1 }}
              block
            />
            <Button
              variant="outline"
              icon="alert"
              label={t("quick.no")}
              onPress={open}
              style={{ flex: 1 }}
              block
            />
          </View>
        ) : owes(like) ? (
          <Button label={t(`next.${o.next_action as "answer_received"}`)} onPress={open} block />
        ) : (
          <Button
            variant="ghost"
            size="sm"
            label={t("open")}
            iconEnd="chevronRight"
            onPress={open}
            haptic={false}
          />
        )}
        {failed ? (
          <Text size={12.5} tone="redText" accessibilityRole="alert">
            {failed}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}
