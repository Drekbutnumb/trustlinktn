import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, SectionList, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { useGuideAnchor } from "@/features/guide";
import { ProofsLink } from "@/features/proofs";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FadeIn,
  goBack,
  Header,
  Icon,
  Input,
  Kicker,
  OwnWords,
  Screen,
  Segmented,
  Skeleton,
  Text,
  useReveal,
} from "@/components/ui";
import { ApiError, useCounters } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { orderHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { ORDER_TABS, ORDERS_SEARCH_DEBOUNCE_MS, type OrderTab } from "../data";
import { appendOlder, factChips, isHero, likeOf, sectionsOf } from "../logic";
import {
  confirmMine,
  listMine,
  mySummary,
  received,
  type MyOrderRow,
  type MySummary,
} from "../orders/api";
import { LIST_TABS, ORDERS_PAGE } from "../orders/data";
import { dayParts, owes, sentenceOf, type Group } from "../orders/rules";
import { DayStub, RouteDots, SignedIn } from "./parts";

/**
 * "Mes commandes" (docs/design/orders-desktop.dc.html, view list; build map ORD-7), on the phone: the
 * facts as one row of chips (zero-aware: "Rien à répondre", never "0 · une réponse de votre part"),
 * the tabs, a search, the orders grouped (à vous, en attente: the store confirms or packs, en route:
 * shipped, terminées) as parcel labels in one
 * column. Each label is one tap target that opens its order (a chevron says so): one plain sentence,
 * the route as five dots with where it stands, the day, the amount for the delivery person; the
 * first one leads the list bigger (the next parcel: its store, its day, its amount). A "reçu" answer
 * or "Confirmer ma commande" sits under the label. Pull to refresh. The facts and the counts are the
 * API's (`/me/orders/summary`), the tab and the search are asked of the API, the older orders come at
 * the end of the list (`before=`).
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
  const theme = useTheme();
  const [tab, setTab] = useState<OrderTab>("all");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [round, setRound] = useState(0);
  const key = `${tab}|${q}|${round}`;
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // the guide "Premiers pas" lights the first order up (its steps with their dates), or the empty
  // state
  const anchor = useGuideAnchor("orders");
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
  // the first orders fade in as they replace the skeletons (the motion language)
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
        // the website's link beside the title; a phone's title row has no room for it
        below={<ProofsLink />}
      />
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
            {/* the group's name stays on one line; its hint gives way (cut at its end) */}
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

/**
 * One fact as a 36 px chip: its name then its number ("À vous 2", in red when something waits),
 * the cash as "À préparer 432 DT"; a zero reads as nothing to do ("Rien à répondre").
 */
function FactChip({ chip }: { chip: ReturnType<typeof factChips>[number] }) {
  const t = useTranslations("orders");
  const tApp = useTranslations("app.checkoutOrders.list");
  const locale = useLocale();
  const theme = useTheme();
  const label = chip.key === "cash" ? tApp("cash") : t(`facts.${chip.key}.k`);
  const value =
    chip.value === null
      ? "—"
      : chip.key === "cash"
        ? `${formatDinars(chip.value, locale)} ${t("dt")}`
        : String(chip.value);
  const words = chip.zero ? tApp(`zero.${chip.key}`) : `${label} ${value}`;
  return (
    <View
      testID={`fact-${chip.key}`}
      accessible
      accessibilityLabel={words}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 36,
        paddingHorizontal: 10,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: chip.hot ? theme.colors.accLine : theme.colors.line,
        backgroundColor: chip.hot ? theme.colors.accBg : theme.colors.panel,
      }}
    >
      {chip.zero ? (
        <Text size={12} weight={600} tone="muted" numberOfLines={1}>
          {words}
        </Text>
      ) : (
        <>
          <Text size={12} weight={600} tone="muted" numberOfLines={1}>
            {label}
          </Text>
          <Text face="mono" size={12.5} weight={700} tone={chip.hot ? "redText" : "text"}>
            {value}
          </Text>
        </>
      )}
    </View>
  );
}

/**
 * One order as a parcel label (one calm line when finished). The label is one tap target that
 * opens the order; its answers ("reçu", "Confirmer ma commande") sit under it. `hero`: the first
 * one, bigger (its store, its day, its amount).
 */
function OrderLabel({
  o,
  group,
  hero,
  onChanged,
}: {
  o: MyOrderRow;
  group: Group;
  hero: boolean;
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
  const stubLabel = t(`stub.${sentence === "delivered" ? "delivered" : "expected"}`);
  const day = dayParts(o.expected_on);
  const answers =
    o.next_action === "confirm" || o.next_action === "answer_received" || owes(like) || !!failed;

  return (
    <Card padded={false} accent={group === "toYou" ? "red" : undefined} testID="order-row">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${o.store?.name ?? ""}, ${t(`sentence.${sentence}`)}`}
        accessibilityHint={t("open")}
        onPress={open}
        style={({ pressed }) => ({
          paddingHorizontal: 14,
          paddingTop: 14,
          paddingBottom: answers ? 10 : 14,
          gap: 10,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <View style={{ flexDirection: "row", gap: 12 }}>
          <ProductPhoto
            url={o.lines_summary?.photo?.thumb_url}
            seed={o.id}
            category={null}
            size={hero ? 64 : 48}
          />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text
              face={hero ? "display" : "sans"}
              weight={700}
              size={hero ? 16 : 13.5}
              numberOfLines={1}
            >
              {o.store?.name}
            </Text>
            <Text face="mono" size={11} tone="muted" numberOfLines={1}>
              {`${o.reference} · `}
              {t("placedOn", {
                date: format.dateTime(new Date(o.created_at), {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            </Text>
            <Text face="display" weight={700} size={hero ? 17 : 15} numberOfLines={2}>
              {t(`sentence.${sentence}`)}
            </Text>
            <Text size={12.5} tone="muted" numberOfLines={1}>
              {o.lines_summary?.first_name}
              {count > 1 ? ` + ${count - 1}` : ""}
            </Text>
          </View>
          <Icon name="chevronRight" size={20} tone="muted" />
        </View>

        <RouteDots order={like} />

        {o.last_message ? (
          <View
            testID="order-last-message"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minHeight: 36,
              paddingHorizontal: 10,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
            }}
          >
            <Icon name="chat" size={14} tone="muted" />
            {/* who, then their words in their own direction (cut at their end in Arabic too) */}
            <View
              style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Text size={12.5} tone="muted">
                {o.last_message.mine ? t("lastMine") : t("lastTheirs")}
              </Text>
              <OwnWords size={12.5} words={o.last_message.preview} />
            </View>
            <Badge count={o.unread} hot />
          </View>
        ) : null}

        {o.last_event && status && ["shipped", "delivered"].includes(o.status) ? (
          <View
            testID="order-track"
            accessible
            accessibilityLabel={`${t("track")}: ${status}`}
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
          >
            <Icon name="truck" size={14} tone="muted" />
            <Text size={12.5} numberOfLines={1} style={{ flexShrink: 1 }}>
              <Text size={12.5} weight={700}>
                {status}
              </Text>
              <Text face="mono" size={11} tone="muted">
                {` · ${format.dateTime(new Date(o.last_event.at), {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}${o.delivery_company ? ` · ${o.delivery_company}` : ""}`}
              </Text>
            </Text>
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
            {hero ? (
              <DayStub iso={o.expected_on} label={stubLabel} />
            ) : (
              <View style={{ gap: 1 }}>
                <Text caps size={10} weight={600} tone="warnText">
                  {stubLabel}
                </Text>
                <Text weight={700} size={13.5} numberOfLines={1}>
                  {day
                    ? format.dateTime(day.date, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })
                    : "—"}
                </Text>
              </View>
            )}
          </View>
          <View style={{ alignItems: "flex-end", gap: 4 }}>
            {hero ? (
              <Text caps size={10} tone="muted">
                {t("toCourier")}
              </Text>
            ) : null}
            <PriceTag
              amount={formatDinars(o.total, locale)}
              unit={t("dt")}
              label={`${t("toCourier")}: ${formatDinars(o.total, locale)} ${t("dt")}`}
              size={hero ? "md" : "sm"}
              style={{ alignSelf: "flex-end" }}
            />
            {o.tracking_number ? (
              <Text face="mono" size={11} tone="muted">
                {o.tracking_number}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>

      {answers ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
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
          ) : null}
          {failed ? (
            <Text size={12.5} tone="redText" accessibilityRole="alert">
              {failed}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
