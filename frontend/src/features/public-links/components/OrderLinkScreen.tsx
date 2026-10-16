"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button, Chip, Icon } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { logout, useMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { signInHref } from "@/lib/auth/guard";
import { useLookupWords } from "@/lib/lookups";
import { formatDinars } from "@/lib/money";
import { orderHref, orderLinkHref, ROUTES } from "@/lib/routes";

import {
  confirmOrder,
  myOrderId,
  orderNotReceived,
  orderReceived,
  publicOrder,
  type PublicOrder,
} from "../api";
import { CONFIRM_FROM, ORDER_ERRORS } from "../data";
import { useOnce } from "../hooks/useOnce";
import {
  canReview,
  claimFromOrderHref,
  DO_PARAM,
  errorWord,
  isKnownStatus,
  isOrderMove,
  linkFailure,
  movesFor,
  orderLinkWithMove,
  storeLinkHref,
  type OrderMove,
} from "../rules";
import { Block, Failure, LinkShell, Loading, Notice, Rows, StoreHead, Ticket } from "./parts";

type MoveError = (typeof ORDER_ERRORS)[number] | "failed";

/**
 * `/o/<token>` (api map 3.6): the link of the WhatsApp message a store sends from its order book.
 * The order as the link shows it (`GET /public/orders/{token}`: reference, store, items, total,
 * payment, delivery company, state; never the buyer's own data), then what the buyer can do:
 * "Confirmer ma commande", and once the parcel left "Je l'ai reçue" / "Je ne l'ai pas reçue".
 * The moves need the sign-in with the order's number: a guest goes to the sign-in with `?next=`
 * back to this link and `?do=<move>`, and the move happens on the way back. "Pas reçue" opens the
 * claim window started from this order; "reçue" offers the review (on the order's page).
 */
export function OrderLinkScreen({ token }: { token: string }) {
  const t = useTranslations("publicLinks.order");
  const order = useOnce(token, publicOrder);
  const { isSignedIn } = useMe();

  if (order.status === "loading")
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="parcel" title={t("ticketK")} testId="order-link">
        <Loading />
      </LinkShell>
    );
  if (order.status === "failed")
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="parcel" title={t("goneTitle")} testId="order-link">
        <Failure
          failure={linkFailure(order.error)}
          error={order.error}
          gone={{
            title: t("goneTitle"),
            text: t("goneText"),
            action: isSignedIn ? (
              <Button asChild variant="outline">
                <Link href={ROUTES.orders}>{t("toOrders")}</Link>
              </Button>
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
  const router = useRouter();
  const auth = useAuth();
  const isSignedIn = auth.status === "signed_in";
  const pending = useSearchParams().get(DO_PARAM);
  const [busy, setBusy] = useState<OrderMove | null>(null);
  const [done, setDone] = useState<OrderMove | null>(null);
  const [error, setError] = useState<MoveError | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);

  const moves = movesFor(order);
  const amount = (value: string) => common("amount", { amount: formatDinars(value, locale) });

  const run = useCallback(
    async (move: OrderMove) => {
      if (!isSignedIn) {
        router.push(signInHref(orderLinkWithMove(token, move)));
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
          router.push(claimFromOrderHref(answer.claim_draft.order_id));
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
    [isSignedIn, onChange, router, token],
  );

  // Back from the sign-in with `?do=<move>`: make the move the buyer clicked, once, and drop the
  // query (a reload must not make it again). After the render, not inside the effect's body.
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current || auth.status === "unknown" || !isOrderMove(pending)) return;
    const move = pending;
    const id = window.setTimeout(() => {
      if (ran.current) return;
      ran.current = true;
      router.replace(orderLinkHref(token));
      if (isSignedIn && movesFor(order).includes(move)) void run(move);
    }, 0);
    return () => window.clearTimeout(id);
  }, [auth.status, isSignedIn, order, pending, router, run, token]);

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

  const backHere = signInHref(orderLinkHref(token));
  const state = isKnownStatus(order.status) ? status(order.status) : order.status;

  return (
    <LinkShell
      eyebrow={t("eyebrow")}
      icon="parcel"
      title={t("title", { reference: order.reference })}
      lead={t("lead")}
      testId="order-link"
    >
      <Ticket label={t("ticketK")} meta={order.reference} testId="order-ticket">
        <StoreHead
          store={order.store}
          extra={
            <Button asChild variant="outline" size="sm">
              <Link href={storeLinkHref(order.store)}>
                {common("seeStore")}
                <Icon name="arrowRight" size={13} strokeWidth={2.4} className="rtl:-scale-x-100" />
              </Link>
            </Button>
          }
        />
        <ul
          className="m-0 mt-4 flex list-none flex-col gap-1.5 border-t border-line2 p-0 pt-4"
          data-testid="order-items"
        >
          {order.items.map((item, i) => {
            const detail = [item.size, item.color].filter(Boolean).join(" · ");
            return (
              <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[14px]">
                <span className="min-w-0 flex-1">
                  <strong>{item.name}</strong>
                  {detail ? <span className="text-muted"> · {detail}</span> : null}
                </span>
                <span className="font-mono text-[12.5px] text-muted">
                  {t("qty", { n: item.qty })}
                </span>
                <span className="font-mono text-[13px]">{amount(item.unit_price)}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 border-t border-line2 pt-4">
          <Rows
            rows={[
              {
                k: t("total"),
                v: (
                  <strong className="font-mono" data-testid="order-total">
                    {amount(order.total)}
                  </strong>
                ),
              },
              { k: t("payment"), v: lookups.named("paymentMethods", order.payment_method) },
              {
                k: t("delivery"),
                v: order.delivery_company ?? (
                  <span className="text-muted">{t("deliveryNone")}</span>
                ),
              },
              {
                k: t("status"),
                v: (
                  <span className="flex flex-wrap items-center gap-2" data-testid="order-status">
                    <span>{state}</span>
                    {order.buyer_confirmed ? (
                      <Chip variant="green">{t("confirmedByYou")}</Chip>
                    ) : null}
                    {order.buyer_answer === "received" ? (
                      <Chip variant="strong">{t("answerReceived")}</Chip>
                    ) : order.buyer_answer === "not_received" ? (
                      <Chip variant="warn">{t("answerNotReceived")}</Chip>
                    ) : null}
                  </span>
                ),
              },
            ]}
          />
        </div>
      </Ticket>

      <Block k={t("doK")} testId="order-moves">
        <div className="flex flex-col gap-3.5">
          {done ? (
            <Notice tone="ok" testId={`order-done-${done}`}>
              {t(`done.${done}`)}
            </Notice>
          ) : null}
          {error ? (
            <div className="flex flex-col items-start gap-2.5">
              <Notice tone="bad" testId={`order-error-${error}`}>
                {t(`errors.${error}`)}
              </Notice>
              {error === "not_the_buyer" ? (
                <Button
                  variant="outline"
                  onClick={async () => {
                    await logout().catch(() => undefined);
                    router.push(backHere);
                  }}
                  data-testid="order-switch"
                >
                  {t("switch")}
                </Button>
              ) : null}
            </div>
          ) : null}

          {order.status === "cancelled" ? (
            <Notice tone="warn" testId="order-cancelled">
              {t("cancelled")}
            </Notice>
          ) : null}

          {moves.length > 0 ? (
            <>
              {!isSignedIn ? (
                <p className="m-0 text-[13.5px] text-text-soft" data-testid="order-sign-in-note">
                  {t("signInNote")}
                </p>
              ) : null}
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {moves.map((move, i) => (
                  <li key={move} className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <Button
                      variant={i === 0 ? "primary" : "outline"}
                      size="lg"
                      loading={busy === move}
                      disabled={busy !== null}
                      onClick={() => void run(move)}
                      data-testid={`order-move-${move}`}
                    >
                      {t(`moves.${move}`)}
                    </Button>
                    <span className="min-w-[200px] flex-1 text-[13px] leading-[1.5] text-muted">
                      {t(`movesHelp.${move}`)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : order.buyer_answer === null &&
            order.status !== "cancelled" &&
            CONFIRM_FROM.includes(order.status) ? (
            <p className="m-0 text-[13.5px] text-muted" data-testid="order-nothing-yet">
              {t("nothingYet")}
            </p>
          ) : null}

          {order.buyer_answer === "received" ? (
            canReview(order) ? (
              <div
                className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
                data-testid="order-review"
              >
                <Button asChild variant="primary" size="lg">
                  <Link
                    href={!isSignedIn ? backHere : orderId ? orderHref(orderId) : ROUTES.orders}
                  >
                    {t("review")}
                  </Link>
                </Button>
                <span className="text-[13px] text-muted">{t("reviewHint")}</span>
              </div>
            ) : (
              <Notice tone="ok" testId="order-rated">
                {t("rated")}
              </Notice>
            )
          ) : null}

          {order.buyer_answer === "not_received" && done !== "not_received" ? (
            !isSignedIn || orderId ? (
              <div
                className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
                data-testid="order-file"
              >
                <Button asChild variant="outline" size="lg">
                  <Link href={orderId ? claimFromOrderHref(orderId) : backHere}>{t("file")}</Link>
                </Button>
                <span className="text-[13px] text-muted">{t("fileHint")}</span>
              </div>
            ) : null
          ) : null}

          {isSignedIn && orderId ? (
            <Link
              href={orderHref(orderId)}
              className="inline-flex items-center gap-1.5 self-start text-[13.5px] font-bold text-text"
              data-testid="order-in-my-orders"
            >
              {t("inMyOrders")}
              <Icon name="arrowRight" size={13} strokeWidth={2.4} className="rtl:-scale-x-100" />
            </Link>
          ) : null}
        </div>
      </Block>
    </LinkShell>
  );
}
