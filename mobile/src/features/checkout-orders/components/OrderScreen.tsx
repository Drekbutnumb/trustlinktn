import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { View, type TextInput } from "react-native";

import { OrderProofs } from "@/features/proofs";
import {
  Button,
  Card,
  EmptyState,
  goBack,
  Header,
  Kicker,
  Screen,
  Skeleton,
  Text,
  useToast,
} from "@/components/ui";
import { ApiError, ApiErrorCode, useCounters, useMe, type Tier } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { useNoScreenCapture } from "@/lib/no-capture";
import { formatDinars } from "@/lib/money";
import { OFFLINE_KEYS, withOffline } from "@/lib/offline";
import { OfflineBand } from "@/lib/offline/OfflineBand";
import { dashboardHref, profileHref, ROUTES, storeOrderHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { getMine, getStore, openOrderConversation, type MyOrder } from "../orders/api";
import { ORDER_UI, orderUiReducer, orderView } from "../orders/flow";
import { claimFromOrder, type ClaimAbout } from "../orders/rules";
import { SideKicker, useLeftWords, useNow } from "./extras";
import { buyerTodoParts } from "./order/BuyerTodo";
import { CashCard, HowItWent, StatusLine } from "./order/Cards";
import { OrderHero } from "./order/Hero";
import { SheetsHost } from "./order/SheetsHost";
import { BuyerSide, copyWith, StoreSide, useStoreFacts } from "./order/Sides";
import { storeTodoParts } from "./order/StoreTodo";
import type { FullOrder, Order, OrderDeps, SheetId } from "./order/types";
import { OrderTalk } from "./OrderTalk";
import { SignedIn } from "./parts";

export function OrderScreen({ id }: { id: string }) {
  const { as } = useLocalSearchParams<{ as?: string }>();
  const store = as === "store";
  return (
    <SignedIn>
      <StoreGate store={store}>
        <OneOrder id={id} store={store} />
      </StoreGate>
    </SignedIn>
  );
}

function StoreGate({ store, children }: { store: boolean; children: ReactNode }) {
  const t = useTranslations("orders");
  const { me } = useMe();
  if (!store || me?.verified_store) return <>{children}</>;
  return (
    <Screen>
      <Header
        titleSize={24}
        title={t("one.title")}
        backLabel={t("one.back")}
        back={() => goBack(ROUTES.orders)}
      />
      <EmptyState
        icon="lock"
        title={t("store.denied")}
        action={
          <Button
            style={{ alignSelf: "center" }}
            label={t("store.deniedLink")}
            onPress={() => router.push(ROUTES.setup as Href)}
          />
        }
      />
    </Screen>
  );
}

function loadOrder(id: string, store: boolean, signal?: AbortSignal) {
  return store
    ? getStore(id, signal).then((value) => ({ value: value as Order, offlineAt: null }))
    : withOffline<Order>(OFFLINE_KEYS.order(id), () => getMine(id, signal));
}

function OneOrder({ id, store }: { id: string; store: boolean }) {
  const t = useTranslations("orders");
  const tBoard = useTranslations("orders.board");
  const tApp = useTranslations("app.checkoutOrders");
  const tiers = useTranslations("tiers");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const counters = useCounters();
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  const [order, setOrder] = useState<Order | null>(null);
  const [offlineAt, setOfflineAt] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [ui, dispatch] = useReducer(orderUiReducer, ORDER_UI);
  const [sheet, setSheet] = useState<SheetId>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [today] = useState(() => new Date());
  const now = useNow();
  const leftWords = useLeftWords();
  const facts = useStoreFacts(!store && order ? ((order as MyOrder).store?.slug ?? null) : null);
  const messageField = useRef<TextInput>(null);

  const load = useCallback(
    (signal?: AbortSignal) =>
      loadOrder(id, store, signal).then(
        (loaded) => {
          setOrder(loaded.value);
          setOfflineAt(loaded.offlineAt);
          setFailed(null);
        },
        (e: unknown) => {
          if (signal?.aborted) return;
          if (!store && isStore && e instanceof ApiError && e.code === ApiErrorCode.notFound)
            router.replace(storeOrderHref(id) as Href);
          else setFailed(e instanceof ApiError ? e.code : "error");
        },
      ),
    [id, store, isStore],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);

  const act = async (run: () => Promise<unknown>, after?: () => void) => {
    dispatch({ type: "start" });
    try {
      await run();
      after?.();
      await load();
      counters.reload().catch(() => undefined);
      dispatch({ type: "done" });
    } catch (e) {
      const message =
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("one.failed");
      dispatch({ type: "failed", notice: message });
      toast.show(message, "error");
    }
  };
  const toClaim = (run: () => Promise<unknown>, about: ClaimAbout) =>
    void act(async () => {
      await run();
      router.push(claimFromOrder(id, about) as Href);
    });

  const back = () => goBack(store ? dashboardHref("orders") : ROUTES.orders);

  const privateShown =
    store &&
    (Object.values(ui.shown).some(Boolean) || !!(order as StoreOrderLike | null)?.buyer_record);
  useNoScreenCapture(privateShown);

  if (failed)
    return (
      <Screen>
        <Header titleSize={24} title={t("one.title")} backLabel={t("one.back")} back={back} />
        <View testID="order-missing">
          <EmptyState icon="orders" title={t("one.missing")} />
        </View>
      </Screen>
    );
  if (!order)
    return (
      <Screen>
        <Header titleSize={24} title={t("one.title")} backLabel={t("one.back")} back={back} />
        <Skeleton height={200} />
        <Skeleton height={260} />
        <Skeleton height={120} />
      </Screen>
    );

  const o = order as FullOrder;
  const view = orderView(o, store, today);
  const offline = offlineAt !== null;
  const deps: OrderDeps = {
    o,
    view,
    busy: ui.busy,
    offline,
    act,
    toClaim,
    openSheet: setSheet,
  };
  const { sentence, urgent, prepare } = view;
  const total = formatDinars(o.total, locale);
  const statusName = (o.status_name as Record<string, string> | null)?.[locale] ?? o.status;
  const n = view.dueDays;
  const dueIn =
    n === null
      ? null
      : n === 0
        ? t("one.when.today")
        : n === 1
          ? t("one.when.tomorrow")
          : t("one.when.on", {
              day: format.dateTime(new Date(`${(o.expected_on ?? "").slice(0, 10)}T12:00:00`), {
                weekday: "long",
                day: "numeric",
                month: "long",
              }),
            });
  const heading =
    !store && sentence === "shipped" && dueIn
      ? t("one.arrives", { when: dueIn })
      : t(`${store ? "sentenceStore" : "sentence"}.${sentence}`);
  const tierLabel = facts ? tiers(`${facts.evidence_state as Tier}.label`) : null;
  const buyerName = o.buyer?.nickname
    ? `@${o.buyer.nickname}`
    : t("one.bookBuyer", { tail: o.buyer_phone_tail ?? "•••" });
  const them = store ? (o.buyer?.nickname ? `@${o.buyer.nickname}` : "") : (o.store?.name ?? "");
  const buyerProfile = o.buyer?.nickname
    ? `${profileHref(o.buyer.nickname)}?order=${encodeURIComponent(o.id)}`
    : null;

  const write = () => {
    if (messageField.current) return messageField.current.focus();
    void act(async () => {
      const c = await openOrderConversation(o.id);
      router.push(`${ROUTES.messages}?c=${(c as { id: string }).id}` as Href);
    });
  };
  const copy = copyWith(toast, tApp("copied"));
  const dayLong = (iso: string) =>
    format.dateTime(new Date(`${iso.slice(0, 10)}T12:00:00`), {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
    });

  const words = { t, leftWords, now };
  const todo = store
    ? storeTodoParts(deps, {
        ...words,
        theme,
        dayLong,
        awaitBuyer: tBoard("card.awaitBuyer"),
        tracking: ui.tracking,
        onTracking: (value) => dispatch({ type: "tracking", value }),
      })
    : buyerTodoParts(deps, { ...words, total, dueIn, reviewed, dayLong });

  const footer = todo.actions ? (
    <View style={{ gap: 8 }}>
      {ui.notice ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {ui.notice}
        </Text>
      ) : null}
      {todo.actions}
    </View>
  ) : undefined;

  return (
    <Screen
      footer={footer}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      refreshing={refreshing}
      testID="order"
    >
      <Header
        titleSize={24}
        title={t("one.title")}
        backLabel={t("one.back")}
        back={back}
        below={<StatusLine deps={deps} statusName={statusName} />}
      />
      {offlineAt !== null ? <OfflineBand at={offlineAt} /> : null}

      <OrderHero
        deps={deps}
        store={store}
        heading={heading}
        total={total}
        statusName={statusName}
        buyerName={buyerName}
        buyerProfile={buyerProfile}
        tierLabel={tierLabel}
        onCopy={(value) => void copy(value)}
        onFixTracking={() => setSheet("fixTracking")}
      />

      <Card
        accent={urgent ? "red" : undefined}
        style={{ borderColor: urgent ? theme.colors.lineHi : theme.colors.line, gap: 8 }}
        testID="todo"
      >
        <Kicker header tone={urgent ? "redText" : "faint"}>
          {prepare ? t("one.prepareK") : t("one.toYouK")}
        </Kicker>
        {todo.body}
        {ui.notice && !todo.actions ? (
          <Text size={12.5} tone="redText" accessibilityRole="alert">
            {ui.notice}
          </Text>
        ) : null}
      </Card>

      <HowItWent deps={deps} />

      <View testID="order-messages" style={{ gap: 6, marginTop: 4 }}>
        <View
          style={{
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line2,
            paddingBottom: 8,
            gap: 2,
          }}
        >
          <Text face="display" weight={700} size={18}>
            {t("talk.title", { name: store ? them || t("talk.bookName") : them })}
          </Text>
          <Text size={12} tone="faint">
            {t("talk.kept")}
          </Text>
        </View>
        <OrderTalk
          orderId={o.id}
          store={store}
          them={them}
          hasMessages={!!o.last_message}
          canTalk={(!store || !!o.buyer) && !offline}
          inputRef={messageField}
        />
      </View>

      <CashCard deps={deps} store={store} total={total} />

      {store ? (
        <BuyerSide
          deps={deps}
          buyerName={buyerName}
          shown={ui.shown}
          onShown={(field, value) => dispatch({ type: "shown", field, value })}
        />
      ) : (
        <StoreSide deps={deps} facts={facts} tierLabel={tierLabel} />
      )}

      <OrderProofs orderId={o.id} side={store ? "store" : "buyer"} status={o.status} />

      <Card style={{ gap: 8 }}>
        <SideKicker>{t("one.problemK")}</SideKicker>
        <Text size={13} tone="muted">
          {t(store ? "one.problemStore" : "one.problemBuyer")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button
            variant="outline"
            size="sm"
            icon="chat"
            label={t("talk.write")}
            disabled={ui.busy || offline}
            onPress={write}
          />
          <Button
            testID="order-open-dispute"
            variant="outline"
            size="sm"
            icon="claims"
            iconEnd="chevronRight"
            label={t("one.openDispute")}
            disabled={offline}
            onPress={() => router.push(claimFromOrder(o.id, store ? "buyer" : "store") as Href)}
          />
        </View>
      </Card>

      <SheetsHost
        deps={deps}
        store={store}
        sheet={sheet}
        onClose={() => setSheet(null)}
        onReload={() => void load()}
        onReviewed={() => setReviewed(true)}
      />
    </Screen>
  );
}

type StoreOrderLike = { buyer_record?: unknown };
