import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Button, Chip, Text, useToast } from "@/components/ui";
import { logout, useMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { formatDinars } from "@/lib/money";
import { orderHref, orderLinkHref, ROUTES } from "@/lib/routes";

import { pendingMove, signInHref } from "../logic";
import {
  confirmOrder,
  myOrderId,
  orderNotReceived,
  orderReceived,
  publicOrder,
  type PublicOrder,
} from "../web/api";
import { CONFIRM_FROM, ORDER_ERRORS } from "../web/data";
import { useOnce } from "../web/hooks/useOnce";
import {
  canReview,
  claimFromOrderHref,
  errorWord,
  isKnownStatus,
  linkFailure,
  movesFor,
  orderLinkWithMove,
  storeLinkHref,
  type OrderMove,
} from "../web/rules";
import { Block, Failure, Hint, LinkShell, Loading, Notice, Rows, StoreHead, Ticket } from "./parts";

type MoveError = (typeof ORDER_ERRORS)[number] | "failed";

/**
 * `/o/<token>` (api map 3.6, the website's OrderLinkScreen): the link of the WhatsApp message a
 * store sends from its order book. The order as the link shows it (`GET /public/orders/{token}`:
 * reference, store, items, total, payment, delivery company, state; never the buyer's own data),
 * then what the buyer can do: "Confirmer ma commande", and once the parcel left "Je l'ai reçue" /
 * "Je ne l'ai pas reçue". The moves need the sign-in with the order's number: a guest goes to the
 * sign-in with `?next=` back to this link and `?do=<move>`, and the move happens on the way back.
 * "Pas reçue" opens the claim window started from this order; "reçue" offers the review (on the
 * order's screen). On the phone: the first move sits in the footer, pull to refresh reads the
 * order again.
 */
export function OrderLinkScreen({ token }: { token: string }) {
  const t = useTranslations("publicLinks.order");
  const order = useOnce(token, publicOrder);
  const { isSignedIn } = useMe();

  if (order.status === "loading")
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="parcel" title={t("ticketK")} testID="order-link">
        <Loading />
      </LinkShell>
    );
  if (order.status === "failed")
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="parcel" title={t("goneTitle")} testID="order-link">
        <Failure
          failure={linkFailure(order.error)}
          error={order.error}
          gone={{
            title: t("goneTitle"),
            text: t("goneText"),
            action: isSignedIn ? (
              <Button
                label={t("toOrders")}
                variant="outline"
                size="lg"
                block
                onPress={() => router.push(ROUTES.orders as Href)}
                testID="order-to-orders"
              />
            ) : undefined,
          }}
          onRetry={order.reload}
        />
      </LinkShell>
    );
  return <OrderView token={token} order={order.data} onChange={order.set} />;
}

function OrderView({
  token,
  order,
  onChange,
}: {
  token: string;
  order: PublicOrder;
  onChange: (order: PublicOrder) => void;
}) {
  const t = useTranslations("publicLinks.order");
  const common = useTranslations("publicLinks.common");
  const status = useTranslations("publicLinks.status");
  const locale = useLocale();
  const lookups = useLookupWords();
  const toast = useToast();
  const auth = useAuth();
  const isSignedIn = auth.status === "signed_in";
  const params = useLocalSearchParams<{ do?: string | string[] }>();
  const pending = pendingMove(params.do);
  const [busy, setBusy] = useState<OrderMove | null>(null);
  const [done, setDone] = useState<OrderMove | null>(null);
  const [error, setError] = useState<MoveError | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const moves = movesFor(order);
  const amount = (value: string) => common("amount", { amount: formatDinars(value, locale) });
  const backHere = signInHref(orderLinkHref(token));

  const run = useCallback(
    async (move: OrderMove) => {
      if (!isSignedIn) {
        // the sign-in replaces this screen and comes back to the link with the move to make
        router.replace(signInHref(orderLinkWithMove(token, move)) as Href);
        return;
      }
      setBusy(move);
      setError(null);
      setDone(null);
      try {
        if (move === "not_received") {
          const answer = await orderNotReceived(token);
          onChange(answer.order);
          setDone(move);
          router.push(claimFromOrderHref(answer.claim_draft.order_id) as Href);
          return;
        }
        onChange(await (move === "confirm" ? confirmOrder(token) : orderReceived(token)));
        setDone(move);
      } catch (e) {
        setError(errorWord(e, ORDER_ERRORS));
      } finally {
        setBusy(null);
      }
    },
    [isSignedIn, onChange, token],
  );

  // Back from the sign-in with `?do=<move>`: make the move the buyer clicked, once, and drop the
  // param (a reload must not make it again). After the render, not inside the effect's body.
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current || auth.status === "unknown" || !pending) return;
    const move = pending;
    const id = setTimeout(() => {
      if (ran.current) return;
      ran.current = true;
      router.setParams({ do: undefined });
      if (isSignedIn && movesFor(order).includes(move)) void run(move);
    }, 0);
    return () => clearTimeout(id);
  }, [auth.status, isSignedIn, order, pending, run]);

  // Signed in as the buyer: this order in "Mes commandes" (the review, the claim, the follow-up).
  const knows = isSignedIn && (order.buyer_confirmed || order.buyer_answer !== null);
  useEffect(() => {
    if (!knows) return;
    const c = new AbortController();
    myOrderId(order.reference, c.signal).then(
      (id) => setOrderId(id),
      () => undefined,
    );
    return () => c.abort();
  }, [knows, order.reference]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      onChange(await publicOrder(token));
    } catch {
      toast.show(common("failed"), "error");
    } finally {
      setRefreshing(false);
    }
  }, [common, onChange, toast, token]);

  const state = isKnownStatus(order.status) ? status(order.status) : order.status;
  const reviewable = order.buyer_answer === "received" && canReview(order);
  const openReview = () =>
    isSignedIn
      ? router.push((orderId ? orderHref(orderId) : ROUTES.orders) as Href)
      : router.replace(backHere as Href);

  const first = moves[0];
  const footer = first ? (
    <Button
      label={t(`moves.${first}`)}
      size="lg"
      block
      loading={busy === first}
      disabled={busy !== null}
      onPress={() => void run(first)}
      testID={`order-move-${first}`}
    />
  ) : reviewable ? (
    <Button label={t("review")} size="lg" block onPress={openReview} testID="order-review" />
  ) : undefined;

  return (
    <LinkShell
      eyebrow={t("eyebrow")}
      icon="parcel"
      title={t("title", { reference: order.reference })}
      lead={t("lead")}
      footer={footer}
      onRefresh={() => void refresh()}
      refreshing={refreshing}
      testID="order-link"
    >
      <Ticket label={t("ticketK")} meta={order.reference} testID="order-ticket">
        <StoreHead
          store={order.store}
          extra={
            <Button
              label={common("seeStore")}
              variant="outline"
              size="sm"
              iconEnd="arrowRight"
              onPress={() => router.push(storeLinkHref(order.store) as Href)}
              testID="order-store"
            />
          }
        />
        <View style={{ gap: 10 }} testID="order-items">
          {order.items.map((item, i) => {
            const detail = [item.size, item.color].filter(Boolean).join(" · ");
            return (
              <View key={i} style={{ flexDirection: "row", alignItems: "baseline", gap: 10 }}>
                <Text size={14} style={{ flex: 1, minWidth: 0 }}>
                  <Text size={14} weight={700}>
                    {item.name}
                  </Text>
                  {detail ? (
                    <Text size={14} tone="muted">
                      {` · ${detail}`}
                    </Text>
                  ) : null}
                </Text>
                <Text face="mono" size={12.5} tone="muted">
                  {t("qty", { n: item.qty })}
                </Text>
                <Text face="mono" size={13}>
                  {amount(item.unit_price)}
                </Text>
              </View>
            );
          })}
        </View>
        <Rows
          rows={[
            {
              k: t("total"),
              v: (
                <Text face="mono" weight={700} size={15} testID="order-total">
                  {amount(order.total)}
                </Text>
              ),
            },
            { k: t("payment"), v: lookups.named("paymentMethods", order.payment_method) },
            {
              k: t("delivery"),
              v: order.delivery_company ?? (
                <Text size={14.5} tone="muted">
                  {t("deliveryNone")}
                </Text>
              ),
            },
            {
              k: t("status"),
              v: (
                <View style={{ gap: 6 }} testID="order-status">
                  <Text size={14.5}>{state}</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {order.buyer_confirmed ? (
                      <Chip variant="green" label={t("confirmedByYou")} />
                    ) : null}
                    {order.buyer_answer === "received" ? (
                      <Chip variant="strong" label={t("answerReceived")} />
                    ) : order.buyer_answer === "not_received" ? (
                      <Chip variant="warn" label={t("answerNotReceived")} />
                    ) : null}
                  </View>
                </View>
              ),
            },
          ]}
        />
      </Ticket>

      <Block k={t("doK")} testID="order-moves">
        {done ? (
          <Notice tone="ok" testID={`order-done-${done}`}>
            {t(`done.${done}`)}
          </Notice>
        ) : null}
        {error ? (
          <View style={{ gap: 10 }}>
            <Notice tone="bad" testID={`order-error-${error}`}>
              {t(`errors.${error}`)}
            </Notice>
            {error === "not_the_buyer" ? (
              <Button
                label={t("switch")}
                variant="outline"
                size="lg"
                block
                onPress={async () => {
                  await logout().catch(() => undefined);
                  router.replace(backHere as Href);
                }}
                testID="order-switch"
              />
            ) : null}
          </View>
        ) : null}

        {order.status === "cancelled" ? (
          <Notice tone="warn" testID="order-cancelled">
            {t("cancelled")}
          </Notice>
        ) : null}

        {moves.length > 0 ? (
          <View style={{ gap: 14 }}>
            {!isSignedIn ? (
              <Text size={13.5} tone="textSoft" testID="order-sign-in-note">
                {t("signInNote")}
              </Text>
            ) : null}
            {moves.map((move, i) => (
              <View key={move} style={{ gap: 6 }}>
                {i === 0 ? (
                  <Text size={14} weight={700}>
                    {t(`moves.${move}`)}
                  </Text>
                ) : (
                  <Button
                    label={t(`moves.${move}`)}
                    variant="outline"
                    size="lg"
                    block
                    loading={busy === move}
                    disabled={busy !== null}
                    onPress={() => void run(move)}
                    testID={`order-move-${move}`}
                  />
                )}
                <Hint>{t(`movesHelp.${move}`)}</Hint>
              </View>
            ))}
          </View>
        ) : order.buyer_answer === null &&
          order.status !== "cancelled" &&
          CONFIRM_FROM.includes(order.status) ? (
          <Hint testID="order-nothing-yet">{t("nothingYet")}</Hint>
        ) : null}

        {order.buyer_answer === "received" ? (
          reviewable ? (
            <View style={{ gap: 6 }} testID="order-review-hint">
              {moves.length > 0 ? (
                <Button
                  label={t("review")}
                  variant="outline"
                  size="lg"
                  block
                  onPress={openReview}
                />
              ) : (
                <Text size={14} weight={700}>
                  {t("review")}
                </Text>
              )}
              <Hint>{t("reviewHint")}</Hint>
            </View>
          ) : (
            <Notice tone="ok" testID="order-rated">
              {t("rated")}
            </Notice>
          )
        ) : null}

        {order.buyer_answer === "not_received" && done !== "not_received" ? (
          !isSignedIn || orderId ? (
            <View style={{ gap: 6 }} testID="order-file">
              <Button
                label={t("file")}
                variant="outline"
                size="lg"
                block
                onPress={() =>
                  orderId
                    ? router.push(claimFromOrderHref(orderId) as Href)
                    : router.replace(backHere as Href)
                }
                testID="order-file-go"
              />
              <Hint>{t("fileHint")}</Hint>
            </View>
          ) : null
        ) : null}

        {isSignedIn && orderId ? (
          <Button
            label={t("inMyOrders")}
            variant="ghost"
            iconEnd="arrowRight"
            onPress={() => router.push(orderHref(orderId) as Href)}
            testID="order-in-my-orders"
          />
        ) : null}
      </Block>
    </LinkShell>
  );
}
