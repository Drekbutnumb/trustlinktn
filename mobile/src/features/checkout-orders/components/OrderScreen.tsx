import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, Pressable, View, type TextInput } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { OrderProofs } from "@/features/proofs";
import {
  Avatar,
  Button,
  Card,
  Chip,
  EmptyState,
  goBack,
  Header,
  Icon,
  IconButton,
  Input,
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
import {
  dashboardHref,
  productHref,
  profileHref,
  ROUTES,
  storeHref,
  storeOrderHref,
} from "@/lib/routes";
import { parseTunisianPhone } from "@/lib/scan";
import { tierLook } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import {
  CONTACT_FIELDS,
  RECORD_ROWS,
  STORE_DAY_CHOICES,
  TRACKING_MAX,
  type ContactField,
} from "../data";
import {
  daysUntil,
  initials,
  likeOf,
  receiptIssuable,
  statusDot,
  stubOf,
  timesOf,
  tokenKey,
} from "../logic";
import {
  asPictured,
  cancelMine,
  confirmMine,
  contact,
  getMine,
  getStore,
  getStoreFacts,
  notReceived,
  openOrderConversation,
  received,
  refusedAtDoor,
  setExpected,
  storeAction,
  storeCancel,
  wentWell,
  type MyOrder,
  type StoreFacts,
  type StoreOrder,
} from "../orders/api";
import { DECLINE_REASONS, RETURN_REASONS, STORE_CANCEL_REASONS } from "../orders/data";
import {
  claimFromOrder,
  confirmedMoves,
  sentenceOf,
  timeLeft,
  type ClaimAbout,
} from "../orders/rules";
import { MyReceipt, OrderNote, SideKicker, StoreReceipt, useLeftWords, useNow } from "./extras";
import {
  AnotherDaySheet,
  OtherDaySheet,
  ReasonSheet,
  ReviewSheet,
  TrackingFixSheet,
} from "./OrderSheets";
import { OrderTalk } from "./OrderTalk";
import { DayStub, Dot, SignedIn, Timeline } from "./parts";

type Order = MyOrder | StoreOrder;
type SheetId =
  null | "decline" | "back" | "cancel" | "another" | "otherDay" | "review" | "fixTracking";

/**
 * One order (docs/design/orders-desktop.dc.html; build map ORD-4…7), on the phone: the journey card
 * (one plain sentence, the day on the parcel label), the route as a timeline with its times, the
 * tracking line, "what to do now" with its buttons fixed in the footer, how it went, the thread, then
 * the amount for the delivery person, the other side, the data of this order. The buyer by default;
 * `?as=store` for the store of the order (its buyer's phone and address shown only here, each display
 * logged and shown to the buyer; while they or her record are on screen, no screenshot). An answer that says something went wrong continues into the claim
 * window with the order (`/disputes/new?order=<id>&about=store|buyer|company`).
 */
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

/** The store's view needs a verified store (`has_verified_store`), as the website's guard. */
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
  // A notification links the order without saying which side reads it: a verified store that is
  // not the buyer of this order goes to the store's view.
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  const [order, setOrder] = useState<Order | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tracking, setTracking] = useState("");
  const [shown, setShown] = useState<Partial<Record<ContactField, string>>>({});
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetId>(null);
  const [refreshing, setRefreshing] = useState(false);
  // "Noter la boutique" sent from this screen (the order's own `rated` says it on the next read)
  const [reviewed, setReviewed] = useState(false);
  const [today] = useState(() => new Date());
  // the time left before an unconfirmed order cancels itself (`confirm_by`), live
  const now = useNow();
  const leftWords = useLeftWords();
  const facts = useStoreFacts(!store && order ? ((order as MyOrder).store?.slug ?? null) : null);
  // the message box's field (null while the conversation is closed or there is none)
  const messageField = useRef<TextInput>(null);

  const load = useCallback(
    (signal?: AbortSignal) =>
      (store ? getStore(id, signal) : getMine(id, signal)).then(
        (o) => {
          setOrder(o as Order);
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
    setBusy(true);
    setNotice(null);
    try {
      await run();
      after?.();
      await load();
      counters.reload().catch(() => undefined);
    } catch (e) {
      const message =
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("one.failed");
      setNotice(message);
      toast.show(message, "error");
    } finally {
      setBusy(false);
    }
  };
  // An answer that says something went wrong continues into the claim window, which reads the
  // order and fills the claim in; it opens only once the answer went through.
  const toClaim = (run: () => Promise<unknown>, about: ClaimAbout) =>
    void act(async () => {
      await run();
      router.push(claimFromOrder(id, about) as Href);
    });

  const back = () => goBack(store ? dashboardHref("orders") : ROUTES.orders);

  // the store's side: her phone or address on screen (each display logged), or her record of
  // finished orders: no screenshot, no recording meanwhile
  const privateShown =
    store && (Object.values(shown).some(Boolean) || !!(order as StoreOrder | null)?.buyer_record);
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

  const o = order as MyOrder & StoreOrder;
  const like = likeOf(o);
  const sentence = sentenceOf(like);
  const times = timesOf(o);
  const lines = o.lines ?? [];
  const total = formatDinars(o.total, locale);
  const statusName = (o.status_name as Record<string, string> | null)?.[locale] ?? o.status;
  const n = daysUntil(o.expected_on, today);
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
  const stub = stubOf(sentence, o.expected_on, times.received);
  // The buyer's parcel is on its way: get the amount ready (drawing: "PRÉPAREZ").
  const prepare = !store && o.status === "shipped" && !o.next_action;
  const urgent = store
    ? ["pending_confirmation", "confirmed", "shipped"].includes(o.status) || !!o.next_action
    : prepare || !!o.next_action || !!o.can_cancel;
  const tierLabel = facts ? tiers(`${facts.evidence_state as Tier}.label`) : null;
  // An order the store typed in its order book names nobody to the store (the number it typed is
  // not tied to an account here): "client · …103", the last 3 digits of that number, like the
  // board, never a bare "@".
  const buyerName = o.buyer?.nickname
    ? `@${o.buyer.nickname}`
    : t("one.bookBuyer", { tail: o.buyer_phone_tail ?? "•••" });
  // the messages' other side: an order-book buyer has no name here ("L'autre partie")
  const them = store ? (o.buyer?.nickname ? `@${o.buyer.nickname}` : "") : (o.store?.name ?? "");
  const oneProduct = lines.length === 1 && lines[0].quantity === 1;
  const proposal =
    (o as { another_day?: { day: string; note: string | null } | null }).another_day ?? null;
  // her record opens inside this order (the profile reads `?order=`; each display logged)
  const buyerProfile = o.buyer?.nickname
    ? `${profileHref(o.buyer.nickname)}?order=${encodeURIComponent(o.id)}`
    : null;

  // "Écrire un message": the message box is on this screen (it takes the focus); without it (a
  // closed conversation) the conversation opens in Messages
  const write = () => {
    if (messageField.current) return messageField.current.focus();
    void act(async () => {
      const c = await openOrderConversation(o.id);
      router.push(`${ROUTES.messages}?c=${(c as { id: string }).id}` as Href);
    });
  };
  const copy = async (value: string) => {
    await Clipboard.setStringAsync(value);
    toast.show(tApp("copied"), "success");
  };
  const dayLong = (iso: string) =>
    format.dateTime(new Date(`${iso.slice(0, 10)}T12:00:00`), {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
    });

  /* ---------------- what to do now: the card's words, its inline controls, the footer's buttons */

  const todo = store ? storeTodo() : buyerTodo();

  const footer = todo.actions ? (
    <View style={{ gap: 8 }}>
      {notice ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {notice}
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
        below={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Text face="mono" size={13} tone="faint">
              {o.reference}
            </Text>
            <View
              testID="order-status"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                height: 28,
                paddingHorizontal: 9,
                borderRadius: theme.radii.sm,
                borderWidth: 1,
                borderColor: theme.colors.line,
              }}
            >
              <Dot color={theme.colors[statusDot(o.status, like.received)]} />
              <Text size={12.5} weight={700}>
                {statusName}
              </Text>
            </View>
          </View>
        }
      />

      {/* the journey card */}
      <Card padded={false} style={{ borderRadius: theme.radii.xl }}>
        <View style={{ flexDirection: "row", gap: 14, padding: 16 }}>
          <ProductPhoto
            url={lines[0]?.photo?.thumb_url}
            seed={o.id}
            category={null}
            size={76}
            radius={theme.radii.tile}
          />
          <View style={{ flex: 1, gap: 4 }}>
            <Text face="display" weight={700} size={21} lineHeight={25}>
              {heading}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {lines.map((l, i) => (
                <Text key={l.id ?? i} size={13.5} tone="muted">
                  {i > 0 ? " · " : ""}
                  {l.product_id ? (
                    <Text
                      size={13.5}
                      tone="muted"
                      accessibilityRole="link"
                      onPress={() => router.push(productHref(l.product_id!) as Href)}
                      style={{ textDecorationLine: "underline" }}
                    >
                      {`${l.quantity} × ${l.name}`}
                    </Text>
                  ) : (
                    `${l.quantity} × ${l.name}`
                  )}
                </Text>
              ))}
            </View>
            <Text size={13} tone="muted" numberOfLines={1}>
              {store && buyerProfile ? (
                <Text
                  size={13}
                  weight={700}
                  accessibilityRole="link"
                  onPress={() => router.push(buyerProfile as Href)}
                  style={{ textDecorationLine: "underline" }}
                >
                  @{o.buyer?.nickname}
                </Text>
              ) : (
                <Text size={13} weight={700}>
                  {store ? buyerName : o.store?.name}
                </Text>
              )}
              {!store && tierLabel ? ` · ${tierLabel}` : ""}
            </Text>
          </View>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 14,
            marginHorizontal: 16,
            paddingVertical: 12,
            borderTopWidth: 1.5,
            borderStyle: "dashed",
            borderTopColor: theme.colors.lineHi,
          }}
        >
          <DayStub iso={stub.iso} label={t(`stub.${stub.label}`)} tone={stub.tone} big />
          <View style={{ flex: 1, alignItems: "flex-end", gap: 4 }}>
            <Text caps size={10} tone="muted">
              {t(store ? "one.toCollect" : "toCourier")}
            </Text>
            <PriceTag amount={total} unit={t("dt")} style={{ alignSelf: "flex-end" }} />
          </View>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14 }}>
          <Timeline order={like} times={times} due={o.expected_on} />
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingStart: 16,
            paddingEnd: 8,
            paddingVertical: 10,
            borderTopWidth: 1,
            borderTopColor: theme.colors.line2,
          }}
        >
          <Icon name="truck" size={17} tone="muted" />
          <View style={{ flex: 1 }}>
            {o.tracking_number ? (
              <>
                <Text weight={700} size={13.5} numberOfLines={1}>
                  {statusName}
                </Text>
                <Text size={12} tone="muted">
                  {o.delivery_company ? `${o.delivery_company} · ` : ""}
                  <Text face="mono" size={12} tone="muted">
                    {t("one.trackNo", { n: o.tracking_number })}
                  </Text>
                  {o.last_event?.at
                    ? ` · ${format.dateTime(new Date(o.last_event.at), {
                        weekday: "short",
                        day: "2-digit",
                        month: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`
                    : ""}
                  {` · ${t("one.trackBy")}`}
                </Text>
              </>
            ) : (
              <>
                <Text weight={700} size={13.5}>
                  {t("one.noTrackingK")}
                </Text>
                <Text size={12} tone="muted">
                  {t("one.noTracking")}
                </Text>
              </>
            )}
          </View>
          {o.tracking_number ? (
            <IconButton
              iconSize={17}
              tone="muted"
              icon="copy"
              label={tApp("copy")}
              onPress={() => void copy(o.tracking_number!)}
            />
          ) : null}
        </View>
        {store && o.status === "shipped" ? (
          <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
            <Button
              testID="tracking-fix"
              variant="ghost"
              size="sm"
              icon="pencil"
              label={t("one.fixTracking.open")}
              onPress={() => setSheet("fixTracking")}
              style={{ paddingHorizontal: 0 }}
            />
          </View>
        ) : null}
      </Card>

      {/* what to do now */}
      <Card
        accent={urgent ? "red" : undefined}
        style={{ borderColor: urgent ? theme.colors.lineHi : theme.colors.line, gap: 8 }}
        testID="todo"
      >
        <Kicker header tone={urgent ? "redText" : "faint"}>
          {prepare ? t("one.prepareK") : t("one.toYouK")}
        </Kicker>
        {todo.body}
        {notice && !todo.actions ? (
          <Text size={12.5} tone="redText" accessibilityRole="alert">
            {notice}
          </Text>
        ) : null}
      </Card>

      {o.how_it_went && (like.received || o.how_it_went.shown) ? (
        <Card testID="how-it-went" style={{ gap: 4 }}>
          <Kicker header tone="muted">
            {t("went.k")}
          </Kicker>
          {o.how_it_went.shown ? (
            <Text size={13.5}>
              {t("went.both", {
                mine: t(o.how_it_went.mine ? "went.yes" : "went.no"),
                theirs: t(o.how_it_went.theirs ? "went.yes" : "went.no"),
              })}
            </Text>
          ) : (
            <Text size={13} tone="muted">
              {t("went.waiting")}
            </Text>
          )}
        </Card>
      ) : null}

      {/* the order's messages */}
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
          // an order typed in the order book for a buyer without an account has no conversation
          canTalk={!store || !!o.buyer}
          inputRef={messageField}
        />
      </View>

      {/* the amount for the delivery person */}
      <Card accent="red" style={{ gap: 8 }}>
        <Kicker header tone="redText">
          {t(store ? "one.toCollect" : "toCourier")}
        </Kicker>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <PriceTag amount={total} unit={t("dt")} />
          <Text size={12.5} tone="muted" style={{ flex: 1 }}>
            {t("one.atDelivery")}
          </Text>
        </View>
        <FactRow k={t(oneProduct ? "one.product" : "one.products")} mono>
          {formatDinars(o.subtotal ?? Number(o.total) - Number(o.fee ?? 0), locale)} {t("dt")}
        </FactRow>
        <FactRow k={t("one.delivery")} last mono>
          {formatDinars(o.fee ?? 0, locale)} {t("dt")}
        </FactRow>
        <Text size={12} tone="faint">
          {t("one.noMoneyHere")}
        </Text>
      </Card>

      {store ? buyerSide() : storeSide()}

      {/* "Mes preuves" for this order: private to each side (the proof locker) */}
      <OrderProofs orderId={o.id} side={store ? "store" : "buyer"} status={o.status} />

      {/* a problem */}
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
            disabled={busy}
            onPress={write}
          />
          <Button
            testID="order-open-dispute"
            variant="outline"
            size="sm"
            icon="claims"
            iconEnd="chevronRight"
            label={t("one.openDispute")}
            onPress={() => router.push(claimFromOrder(o.id, store ? "buyer" : "store") as Href)}
          />
        </View>
      </Card>

      {/* the sheets */}
      <ReasonSheet
        testID="decline-sheet"
        open={sheet === "decline"}
        onClose={() => setSheet(null)}
        title={t("todo.declineWhy")}
        reasons={DECLINE_REASONS}
        label={(r) => t(`decline.${r}`)}
        confirmLabel={t("todo.decline")}
        busy={busy}
        onConfirm={(reason) =>
          void act(
            () => storeAction(o.id, "decline", { reason }),
            () => setSheet(null),
          )
        }
      />
      <ReasonSheet
        testID="back-sheet"
        open={sheet === "back"}
        onClose={() => setSheet(null)}
        title={t("todo.backWhy")}
        reasons={RETURN_REASONS}
        label={(r) => t(`back.${r}`)}
        confirmLabel={t("todo.cameBack")}
        busy={busy}
        onConfirm={(r) =>
          void act(
            () => storeAction(o.id, "returned", { note: `reason: ${r}` }),
            () => setSheet(null),
          )
        }
      />
      <ReasonSheet
        testID="store-cancel-sheet"
        open={sheet === "cancel"}
        onClose={() => setSheet(null)}
        title={t("todo.cancelWhy")}
        reasons={STORE_CANCEL_REASONS}
        label={(r) => t(`storeCancel.${r}`)}
        confirmLabel={t("todo.storeCancel")}
        busy={busy}
        onConfirm={(r) =>
          void act(
            () => storeCancel(o.id, r),
            () => setSheet(null),
          )
        }
      />
      {!store ? (
        <>
          <AnotherDaySheet
            open={sheet === "another"}
            onClose={() => setSheet(null)}
            orderId={o.id}
            onSent={() => {
              setSheet(null);
              toast.show(t("another.sent"), "success");
              void load();
            }}
          />
          <ReviewSheet
            open={sheet === "review"}
            onClose={() => setSheet(null)}
            orderId={o.id}
            onDone={() => {
              setSheet(null);
              setReviewed(true);
              toast.show(t("review.done"), "success");
            }}
          />
        </>
      ) : (
        <>
          <OtherDaySheet
            open={sheet === "otherDay"}
            onClose={() => setSheet(null)}
            count={STORE_DAY_CHOICES}
            busy={busy}
            onPick={(day) =>
              void act(
                () => setExpected(o.id, day),
                () => setSheet(null),
              )
            }
          />
          <TrackingFixSheet
            open={sheet === "fixTracking"}
            onClose={() => setSheet(null)}
            orderId={o.id}
            onSaved={() => {
              setSheet(null);
              void load();
            }}
          />
        </>
      )}
    </Screen>
  );

  /* ---------------- the buyer */

  function buyerTodo(): { body: ReactNode; actions?: ReactNode } {
    // an order a store typed for her number: she confirms it only if it is hers
    if (o.next_action === "confirm")
      return {
        body: (
          <View testID="confirm-mine-box" style={{ gap: 6 }}>
            <TodoTitle>{t("todo.typed.title", { store: o.store?.name ?? "" })}</TodoTitle>
            <TodoText>{t("todo.typed.text")}</TodoText>
            <Text size={13} tone="muted">
              {t("todo.typed.notMine")}
            </Text>
          </View>
        ),
        actions: (
          <Button
            testID="confirm-mine"
            block
            size="lg"
            label={t("todo.typed.button")}
            loading={busy}
            disabled={busy}
            onPress={() => void act(() => confirmMine(o.id))}
          />
        ),
      };
    const left = timeLeft(o.confirm_by, now);
    if (o.can_cancel)
      return {
        body: (
          <>
            <TodoTitle>{t("todo.cancelTitle")}</TodoTitle>
            {left ? (
              <LeftLine testID="confirm-left">
                {left.past
                  ? t("todo.left.storePast")
                  : t("todo.left.storeHas", { left: leftWords(left) })}
              </LeftLine>
            ) : null}
            <TodoText>{t("todo.cancelText")}</TodoText>
          </>
        ),
        actions: (
          <Button
            testID="cancel-order"
            variant="secondary"
            block
            size="lg"
            label={t("todo.cancel")}
            loading={busy}
            disabled={busy}
            onPress={() => void act(() => cancelMine(o.id))}
          />
        ),
      };
    if (o.next_action === "answer_received")
      return {
        body: (
          <>
            <TodoTitle>{t("todo.receivedTitle")}</TodoTitle>
            <TodoText>{t("todo.receivedText")}</TodoText>
          </>
        ),
        actions: (
          <Pair
            first={
              <Button
                testID="received-yes"
                block
                size="lg"
                label={t("todo.yesReceived")}
                disabled={busy}
                onPress={() => void act(() => received(o.id))}
              />
            }
            second={
              <Button
                testID="received-no"
                variant="secondary"
                block
                size="lg"
                label={t("todo.notReceived")}
                disabled={busy}
                onPress={() => toClaim(() => notReceived(o.id), "store")}
              />
            }
          />
        ),
      };
    if (o.next_action === "answer_as_pictured")
      return {
        body: <TodoTitle>{t("todo.asPicturedTitle")}</TodoTitle>,
        actions: (
          <Pair
            first={
              <Button
                testID="as-pictured-yes"
                block
                size="lg"
                label={t("todo.yes")}
                disabled={busy}
                onPress={() => void act(() => asPictured(o.id, true))}
              />
            }
            second={
              <Button
                testID="as-pictured-no"
                variant="secondary"
                block
                size="lg"
                label={t("todo.no")}
                disabled={busy}
                onPress={() => toClaim(() => asPictured(o.id, false), "store")}
              />
            }
          />
        ),
      };
    if (o.status === "shipped" || o.status === "confirmed")
      return {
        body: (
          <>
            {prepare ? (
              <>
                <TodoTitle>
                  {t("one.prepareTitle", { total, when: dueIn ?? t("one.when.atDelivery") })}
                </TodoTitle>
                <TodoText>{t("one.prepareText")}</TodoText>
              </>
            ) : (
              <TodoTitle>{t(`todo.wait.${sentence}`)}</TodoTitle>
            )}
            {o.another_day ? (
              <Text size={13.5} tone="muted" testID="another-day-pending">
                {t("another.pending", { day: dayLong(o.another_day.day) })}
              </Text>
            ) : (
              <Button
                testID="another-day"
                variant="secondary"
                icon="calendar"
                label={t("another.open")}
                onPress={() => setSheet("another")}
                style={{ marginTop: 4 }}
              />
            )}
          </>
        ),
      };
    if (o.buyer_answer === "received")
      return {
        body: (
          <>
            <TodoTitle>{t(`todo.wait.${sentence}`)}</TodoTitle>
            {/* one review per order: the order says whether it has one (`rated`), so nothing is
                asked of the server to know it (no GET …/review and its 404 on every order) */}
            {reviewed || o.rated ? (
              <Text size={13} tone="green" testID="review-done">
                {t("review.done")}
              </Text>
            ) : (
              <Button
                testID="review-open"
                variant="secondary"
                icon="star"
                label={t("review.open")}
                onPress={() => setSheet("review")}
                style={{ marginTop: 4 }}
              />
            )}
          </>
        ),
      };
    return { body: <TodoTitle>{t(`todo.wait.${sentence}`)}</TodoTitle> };
  }

  /* ---------------- the store */

  function storeTodo(): { body: ReactNode; actions?: ReactNode } {
    const steps = storeSteps();
    if (proposal && (o.status === "confirmed" || o.status === "shipped"))
      return {
        body: (
          <>
            <View
              testID="day-proposal"
              style={{
                gap: 6,
                padding: 12,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: theme.colors.warnText,
                backgroundColor: theme.colors.warnBg,
              }}
            >
              <Text weight={700} size={13.5}>
                {t("another.proposed", { day: dayLong(proposal.day) })}
              </Text>
              {proposal.note ? (
                <Text size={13} tone="muted">
                  « {proposal.note} »
                </Text>
              ) : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Button
                  testID="day-take"
                  size="sm"
                  label={t("another.take")}
                  disabled={busy}
                  onPress={() => void act(() => setExpected(o.id, proposal.day))}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  icon="calendar"
                  label={t("another.setOther")}
                  disabled={busy}
                  onPress={() => setSheet("otherDay")}
                />
              </View>
            </View>
            {steps.body}
          </>
        ),
        actions: steps.actions,
      };
    return steps;
  }

  function storeSteps(): { body: ReactNode; actions?: ReactNode } {
    if (o.status === "shipped")
      return {
        body: (
          <>
            <TodoTitle>{t("todo.shippedTitle")}</TodoTitle>
            <TodoText>{t("todo.shippedText")}</TodoText>
            <Button
              testID="store-refused"
              variant="secondary"
              label={t("todo.refused")}
              disabled={busy}
              onPress={() => void act(() => refusedAtDoor(o.id))}
              style={{ marginTop: 4 }}
            />
          </>
        ),
        actions: (
          <Pair
            first={
              <Button
                testID="store-delivered"
                block
                size="lg"
                label={t("todo.delivered")}
                disabled={busy}
                onPress={() => void act(() => storeAction(o.id, "delivered"))}
              />
            }
            second={
              <Button
                testID="store-returned"
                variant="secondary"
                block
                size="lg"
                label={t("todo.cameBack")}
                disabled={busy}
                onPress={() => setSheet("back")}
              />
            }
          />
        ),
      };
    if (o.status === "pending_confirmation") {
      const left = timeLeft(o.confirm_by, now);
      return {
        body: (
          <>
            <TodoTitle>{t("todo.confirmTitle")}</TodoTitle>
            {left ? (
              <LeftLine testID="confirm-left">
                {left.past
                  ? t("todo.left.youPast")
                  : t("todo.left.youHave", { left: leftWords(left) })}
              </LeftLine>
            ) : (
              <TodoText>{t("todo.confirmText")}</TodoText>
            )}
          </>
        ),
        actions: (
          <Pair
            first={
              <Button
                testID="store-confirm"
                block
                size="lg"
                label={t("todo.confirm")}
                disabled={busy}
                onPress={() => void act(() => storeAction(o.id, "confirm"))}
              />
            }
            second={
              <Button
                variant="secondary"
                block
                size="lg"
                label={t("todo.decline")}
                disabled={busy}
                onPress={() => setSheet("decline")}
              />
            }
          />
        ),
      };
    }
    if (o.status === "confirmed") {
      // the buttons follow the moves the API allows and the delivery mode (open question 26):
      // "Remis au livreur" only when a carrier takes the parcel
      const mode = o.delivery?.mode ?? null;
      const moves = confirmedMoves(o.actions ?? [], mode);
      const kind = mode === "pickup" ? "pickup" : mode === "own" ? "own" : null;
      const handOver = moves.handOver ? (
        <Button
          testID="store-handed-over"
          variant={moves.ship ? "secondary" : "primary"}
          block={!moves.ship}
          size={moves.ship ? "sm" : "lg"}
          label={moves.handOver === "to_buyer" ? t("todo.handedToBuyer") : t("todo.handedOver")}
          disabled={busy}
          onPress={() => void act(() => storeAction(o.id, "delivered"))}
        />
      ) : null;
      const notPickedUp = moves.notPickedUp ? (
        <Button
          testID="store-not-picked-up"
          variant="secondary"
          block={!moves.ship}
          size={moves.ship ? "sm" : "lg"}
          label={t("todo.notPickedUp")}
          disabled={busy}
          onPress={() => void act(() => storeAction(o.id, "not-picked-up"))}
        />
      ) : null;
      return {
        body: (
          <>
            <TodoTitle>{kind ? t(`todo.mode.${kind}.title`) : t("todo.shipTitle")}</TodoTitle>
            <TodoText>{kind ? t(`todo.mode.${kind}.text`) : t("todo.shipText")}</TodoText>
            {moves.ship ? (
              <>
                <Input
                  testID="tracking-input"
                  value={tracking}
                  onChangeText={setTracking}
                  placeholder={t("todo.trackingPh")}
                  accessibilityLabel={t("todo.trackingPh")}
                  maxLength={TRACKING_MAX}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  mono
                />
                {handOver ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
                    {handOver}
                  </View>
                ) : null}
              </>
            ) : null}
            {moves.pickupWaits ? (
              <Text size={12.5} tone="muted" testID="pickup-waits">
                {t("todo.mode.pickup.wait")}
              </Text>
            ) : null}
            {moves.cancel ? (
              <View
                style={{
                  marginTop: 4,
                  paddingTop: 8,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.line2,
                }}
              >
                <Button
                  testID="store-cancel"
                  variant="subtle"
                  size="sm"
                  label={t("todo.storeCancel")}
                  disabled={busy}
                  onPress={() => setSheet("cancel")}
                  style={{ alignSelf: "flex-start" }}
                />
              </View>
            ) : null}
          </>
        ),
        actions: moves.ship ? (
          <Button
            testID="store-ship"
            block
            size="lg"
            icon="truck"
            label={t("todo.ship")}
            disabled={busy}
            onPress={() =>
              void act(() => storeAction(o.id, "ship", { tracking_number: tracking || null }))
            }
          />
        ) : handOver && notPickedUp ? (
          <Pair first={handOver} second={notPickedUp} />
        ) : (
          (handOver ?? notPickedUp ?? undefined)
        ),
      };
    }
    // the store's view: its own next actions (the buyer's and the store's codes differ)
    if ((o.next_action as string | null | undefined) === "answer_how_it_went")
      return {
        body: <TodoTitle>{t("todo.wentTitle")}</TodoTitle>,
        actions: (
          <Pair
            first={
              <Button
                testID="went-well-yes"
                block
                size="lg"
                label={t("todo.yes")}
                disabled={busy}
                onPress={() => void act(() => wentWell(o.id, true))}
              />
            }
            second={
              <Button
                testID="went-well-no"
                variant="secondary"
                block
                size="lg"
                label={t("todo.aProblem")}
                disabled={busy}
                onPress={() => toClaim(() => wentWell(o.id, false), "buyer")}
              />
            }
          />
        ),
      };
    if (o.status === "refused" || o.status === "returned")
      // the parcel came back: a claim about the buyer, or about the delivery company that carried
      // it, starts from this order (the claim window fills it in)
      return {
        body: (
          <>
            <Text size={14}>{t(`todo.waitStore.${sentence}`)}</Text>
            <Text size={12.5} tone="muted">
              {t("todo.reportNote")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
              <Button
                testID="report-buyer"
                variant="outline"
                size="sm"
                icon="flag"
                label={t("todo.reportBuyer")}
                onPress={() => router.push(claimFromOrder(o.id, "buyer") as Href)}
              />
              {o.tracking?.carrier_code ? (
                <Button
                  testID="report-company"
                  variant="outline"
                  size="sm"
                  icon="truck"
                  label={t("todo.reportCompany")}
                  onPress={() => router.push(claimFromOrder(o.id, "company") as Href)}
                />
              ) : null}
            </View>
          </>
        ),
      };
    return {
      body: (
        <>
          <Text size={14}>{t(`todo.waitStore.${sentence}`)}</Text>
          {o.status === "delivered" && !like.received ? (
            <Chip icon="timer" label={tBoard("card.awaitBuyer")} />
          ) : null}
        </>
      ),
    };
  }

  /* ---------------- the other side */

  function buyerSide() {
    return (
      <Card testID="buyer-side" style={{ gap: 8 }}>
        <SideKicker>{t("one.buyerK")}</SideKicker>
        <Pressable
          accessibilityRole={buyerProfile ? "link" : undefined}
          disabled={!buyerProfile}
          onPress={() => buyerProfile && router.push(buyerProfile as Href)}
          testID="buyer-profile-link"
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 44,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Avatar name={o.buyer?.nickname ?? "?"} size={34} />
          <Text
            weight={700}
            size={14}
            style={{ flex: 1 }}
            testID={o.buyer?.nickname ? undefined : "buyer-book"}
          >
            {buyerName}
          </Text>
          {buyerProfile ? <Icon name="chevronRight" size={16} tone="faint" /> : null}
        </Pressable>
        {o.buyer_record ? (
          <View>
            {RECORD_ROWS.map((r, i) => (
              <FactRow key={r.key} k={t(`record.${r.key}`)} last={i === RECORD_ROWS.length - 1}>
                {String(o.buyer_record![r.field])}
              </FactRow>
            ))}
          </View>
        ) : (
          <Text size={12.5} tone="muted">
            {t("record.afterConfirm")}
          </Text>
        )}
        <View style={{ marginTop: 8 }}>
          <SideKicker>{t("one.toDeliver")}</SideKicker>
        </View>
        {CONTACT_FIELDS.map((f) => (
          <View
            key={f}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
          >
            <Icon name={f === "phone" ? "phone" : "mapPin"} size={16} tone="muted" />
            {shown[f] ? (
              <>
                <Text face="mono" size={13} style={{ flex: 1 }} testID={`contact-${f}`} selectable>
                  {/* the phone grouped ("+216 23 510 102"), left to right in Arabic too */}
                  {f === "phone"
                    ? `⁦${parseTunisianPhone(shown[f]!)?.display ?? shown[f]}⁩`
                    : shown[f]}
                </Text>
                {f === "phone" ? (
                  <IconButton
                    iconSize={17}
                    tone="muted"
                    icon="phone"
                    label={tApp("call")}
                    onPress={() => void Linking.openURL(`tel:${shown[f]!.replace(/\s+/g, "")}`)}
                  />
                ) : null}
                <IconButton
                  iconSize={17}
                  tone="muted"
                  icon="copy"
                  label={tApp("copy")}
                  onPress={() => void copy(shown[f]!)}
                />
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                label={t(`one.show.${f}`)}
                disabled={!o.contact_open || busy}
                onPress={() =>
                  void act(async () => {
                    const out = await contact(o.id, f);
                    setShown((s) => ({
                      ...s,
                      [f]: String((out as { value?: string }).value ?? ""),
                    }));
                  })
                }
              />
            )}
          </View>
        ))}
        <Text size={12} tone="faint">
          {t("one.contactNote")}
        </Text>
        {o.contact_open && o.contact_until ? (
          <Text size={12} tone="faint">
            {tApp("contactUntil", {
              date: format.dateTime(new Date(o.contact_until), {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              }),
            })}
          </Text>
        ) : null}
        {receiptIssuable(o.status) ? (
          <View style={{ marginTop: 10 }}>
            <StoreReceipt orderId={o.id} number={o.receipt_number ?? null} />
          </View>
        ) : null}
        <View style={{ marginTop: 10 }}>
          <OrderNote key={o.id} orderId={o.id} note={o.note ?? null} />
        </View>
      </Card>
    );
  }

  function storeSide() {
    return (
      <>
        <Card testID="store-side" style={{ gap: 8 }}>
          <SideKicker>{t("one.storeK")}</SideKicker>
          <Pressable
            accessibilityRole={o.store?.slug ? "link" : undefined}
            disabled={!o.store?.slug}
            onPress={() => o.store?.slug && router.push(storeHref(o.store.slug) as Href)}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: theme.radii.tile,
                backgroundColor: theme.colors.panel2,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text face="display" weight={700} size={11.5} tone="avatarText">
                {initials(o.store?.name ?? "")}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text weight={700} size={14} numberOfLines={1}>
                {o.store?.name}
              </Text>
              {facts ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Dot
                    size={7}
                    color={
                      theme.colors[
                        tokenKey(tierLook(facts.evidence_state as Tier).color) as keyof ThemeColors
                      ]
                    }
                  />
                  <Text size={12.5} tone="muted">
                    {tierLabel}
                  </Text>
                </View>
              ) : null}
            </View>
            {o.store?.slug ? <Icon name="chevronRight" size={16} tone="faint" /> : null}
          </Pressable>
          {facts ? <StoreFactsLines facts={facts} /> : null}
        </Card>
        {o.receipt_number ? (
          <Card style={{ gap: 8 }}>
            <MyReceipt orderId={o.id} number={o.receipt_number} store={o.store?.name ?? ""} />
          </Card>
        ) : null}
        <Card testID="my-data" style={{ gap: 8 }}>
          <SideKicker>{t("one.myDataK")}</SideKicker>
          {CONTACT_FIELDS.map((f) => (
            <View key={f} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Icon name={f === "phone" ? "phone" : "mapPin"} size={15} tone="muted" />
              <Text face="mono" size={12.5}>
                {f === "phone"
                  ? t("one.yourPhone")
                  : o.delivery?.city
                    ? t("one.yourAddressIn", { city: o.delivery.city })
                    : t("one.yourAddress")}
              </Text>
            </View>
          ))}
          <Text size={12} tone="faint">
            {t("one.myDataText", { store: o.store?.name ?? "" })}
          </Text>
          {(o.contact_views ?? []).length > 0 ? (
            <View style={{ gap: 4 }} testID="contact-views">
              {(o.contact_views ?? []).map((v, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Icon name="eye" size={12} tone="faint" />
                  <Text size={12} tone="faint">
                    {t(`one.viewed.${v.field}`)} ·{" "}
                    {format.dateTime(new Date(v.at), {
                      weekday: "short",
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </Card>
      </>
    );
  }
}

/* ---------------------------------------------------------------- small pieces */

function TodoTitle({ children }: { children: ReactNode }) {
  return (
    <Text face="display" weight={700} size={18.5} lineHeight={24}>
      {children}
    </Text>
  );
}

function TodoText({ children }: { children: ReactNode }) {
  return (
    <Text size={14} tone="muted" lineHeight={21}>
      {children}
    </Text>
  );
}

/** What is left before the order cancels itself, with the timer (website `confirm-left`). */
function LeftLine({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <View style={{ paddingTop: 3 }}>
        <Icon name="timer" size={15} tone="warnText" />
      </View>
      <Text size={14} tone="muted" lineHeight={21} style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/** Two buttons side by side in the footer (the main one first). */
function Pair({ first, second }: { first: ReactNode; second: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <View style={{ flex: 1 }}>{first}</View>
      <View style={{ flex: 1 }}>{second}</View>
    </View>
  );
}

/** A fact's line: its name, its value at the end. */
function FactRow({
  k,
  children,
  last = false,
  mono = false,
}: {
  k: string;
  children: ReactNode;
  last?: boolean;
  /** Amounts in the mono face (the website's font-mono); facts in bold sans. */
  mono?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        gap: 10,
        paddingVertical: 7,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: theme.colors.line2,
      }}
    >
      <Text size={13} tone="muted" style={{ flexShrink: 1 }}>
        {k}
      </Text>
      <Text size={13} weight={700} face={mono ? "mono" : "sans"}>
        {children}
      </Text>
    </View>
  );
}

/** The store's facts kept by TrustLinkTN (its public page), once per store; none for `null`. */
function useStoreFacts(slug: string | null): StoreFacts | null {
  const [got, setGot] = useState<{ slug: string; facts: StoreFacts } | null>(null);
  useEffect(() => {
    if (!slug) return;
    const c = new AbortController();
    getStoreFacts(slug, c.signal).then(
      (facts) => setGot({ slug, facts }),
      () => undefined,
    );
    return () => c.abort();
  }, [slug]);
  return slug && got?.slug === slug ? got.facts : null;
}

/** The order's "La boutique" lines (drawing orders-desktop): three facts kept by TrustLinkTN
 * (finished orders, reply time, "comme sur la photo"); never a score, never a label. */
function StoreFactsLines({ facts }: { facts: StoreFacts }) {
  const t = useTranslations("orders.one.facts");
  const rows: [string, string][] = [
    [t("finished"), String(facts.orders.finished_total)],
    [
      t("reply"),
      facts.reply_hours == null
        ? t("none")
        : facts.reply_hours < 1
          ? t("minutes", { n: Math.max(1, Math.round(facts.reply_hours * 60)) })
          : t("hours", { n: Math.round(facts.reply_hours) }),
    ],
    [
      t("pictured"),
      facts.as_pictured.answered
        ? t("outOf", { yes: facts.as_pictured.yes, n: facts.as_pictured.answered })
        : t("none"),
    ],
  ];
  return (
    <View testID="store-facts">
      {rows.map(([k, v], i) => (
        <FactRow key={k} k={k} last={i === rows.length - 1}>
          {v}
        </FactRow>
      ))}
    </View>
  );
}
