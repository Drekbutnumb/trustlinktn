"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { ApiError, ApiErrorCode, useMe, type Tier } from "@/lib/api";
import { uploadMedia } from "@/lib/api/uploads";
import { RequireAuth } from "@/lib/auth/guard";
import { formatDinars } from "@/lib/money";
import { dashboardHref, orderHref, ROUTES, storeHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";

import {
  asPictured,
  cancelMine,
  contact,
  getMine,
  getStore,
  openOrderConversation,
  notReceived,
  received,
  storeAction,
  wentWell,
  type MyOrder,
  type StoreOrder,
  getStoreFacts,
  type StoreFacts,
  fixTracking,
  anotherDay,
  refusedAtDoor,
  storeCancel,
  myReview,
  writeReview,
  orderThread,
  type ThreadItem,
  setExpected,
} from "../api";
import { ANOTHER_DAY_MAX, DECLINE_REASONS, RETURN_REASONS, STORE_CANCEL_REASONS } from "../data";
import { sentenceOf } from "../rules";
import { DayStub, RouteLine } from "./parts";

type Order = MyOrder | StoreOrder;

/**
 * One order (docs/design/orders-desktop.dc.html; build map ORD-4…7): the journey card (one plain
 * sentence, the route line with its times, the tracking line), "what to do now" for who looks, and
 * on the right the amount for the delivery person, the other side, the data of this order. The buyer
 * by default; `?as=store` for the store of the order.
 */
export function OrderScreen({ id }: { id: string }) {
  const t = useTranslations("orders");
  const params = useSearchParams();
  const store = params.get("as") === "store";
  return (
    <RequireAuth fallback={<AppPage title={t("one.title")} narrow />} verifiedStore={store}>
      <OneOrder id={id} store={store} />
    </RequireAuth>
  );
}

function OneOrder({ id, store }: { id: string; store: boolean }) {
  const t = useTranslations("orders");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tracking, setTracking] = useState("");
  const [shown, setShown] = useState<{ phone?: string; address?: string }>({});
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<(typeof DECLINE_REASONS)[number]>("out_of_stock");
  const [backReason, setBackReason] = useState<(typeof RETURN_REASONS)[number]>("unreachable");
  const [cancelReason, setCancelReason] =
    useState<(typeof STORE_CANCEL_REASONS)[number]>("out_of_stock");
  // A notification links the order without saying which side reads it: a verified store that is
  // not the buyer of this order goes to the store's view.
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  const format = useFormatter();

  const load = useCallback(
    (signal?: AbortSignal) =>
      (store ? getStore(id, signal) : getMine(id, signal)).then(
        (o) => setOrder(o as Order),
        (e: unknown) => {
          if (signal?.aborted) return;
          if (!store && isStore && e instanceof ApiError && e.code === ApiErrorCode.notFound)
            router.replace(`${orderHref(id)}?as=store`);
          else setFailed(e instanceof ApiError ? e.code : "error");
        },
      ),
    [id, store, isStore, router],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);

  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setNotice(null);
    try {
      await run();
      await load();
    } catch (e) {
      setNotice(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("one.failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  if (failed)
    return (
      <AppPage title={t("one.title")} narrow>
        <p className="text-muted" data-testid="order-missing">
          {t("one.missing")}
        </p>
      </AppPage>
    );
  if (!order) return <AppPage title={t("one.title")} narrow />;

  const o = order as MyOrder & StoreOrder;
  const like = {
    status: o.status,
    received: o.buyer_answer === "received",
    nextAction: o.next_action ?? null,
  };
  const sentence = sentenceOf(like);
  const times: Record<string, string | null> = {};
  for (const s of o.steps ?? []) times[s.status] = s.at;
  if (o.buyer_answer === "received") times.received = o.last_event?.at ?? null;
  const lines = o.lines ?? [];
  // The right column; on screens without it (the frame hides it below 1181px) it ends the page.
  const side = (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-line bg-panel p-4">
        <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-red uppercase">
          {t(store ? "one.toCollect" : "toCourier")}
        </p>
        <div className="mt-2 flex items-center gap-2">
          <PriceTag amount={formatDinars(o.total, locale)} unit={t("dt")} />
          <span className="text-[12px] text-muted">{t("one.atDelivery")}</span>
        </div>
        <dl className="m-0 mt-3 grid grid-cols-[1fr_auto] gap-y-1 text-[13px]">
          <dt className="text-muted">{t("one.products")}</dt>
          <dd className="m-0 font-mono">
            {formatDinars(o.subtotal ?? Number(o.total) - Number(o.fee ?? 0), locale)} {t("dt")}
          </dd>
          <dt className="text-muted">{t("one.delivery")}</dt>
          <dd className="m-0 font-mono">
            {formatDinars(o.fee ?? 0, locale)} {t("dt")}
          </dd>
        </dl>
        <p className="m-0 mt-2 text-[11.5px] text-muted">{t("one.noMoneyHere")}</p>
      </section>

      {store ? (
        <section className="rounded-xl border border-line bg-panel p-4" data-testid="buyer-side">
          <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            {t("one.buyerK")}
          </p>
          <strong className="block">@{o.buyer?.nickname ?? "—"}</strong>
          {o.buyer_record ? (
            <dl className="m-0 mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-[12.5px]">
              <dt className="text-muted">{t("record.received")}</dt>
              <dd className="m-0 font-mono">{o.buyer_record.orders_received}</dd>
              <dt className="text-muted">{t("record.returned")}</dt>
              <dd className="m-0 font-mono">{o.buyer_record.orders_returned}</dd>
              <dt className="text-muted">{t("record.notPickedUp")}</dt>
              <dd className="m-0 font-mono">{o.buyer_record.not_picked_up}</dd>
            </dl>
          ) : (
            <p className="m-0 mt-1 text-[12px] text-muted">{t("record.afterConfirm")}</p>
          )}
          <p className="m-0 mt-3 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            {t("one.toDeliver")}
          </p>
          {(["phone", "address"] as const).map((f) => (
            <div key={f} className="mt-1 flex items-center gap-2 text-[13px]">
              <Icon name={f === "phone" ? "phone" : "mapPin"} size={13} />
              {shown[f] ? (
                <span className="font-mono" data-testid={`contact-${f}`}>
                  {shown[f]}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={!o.contact_open}
                  className="border-0 bg-transparent p-0 text-[13px] font-bold text-text underline disabled:text-muted disabled:no-underline"
                  onClick={() =>
                    void act(async () => {
                      const out = await contact(o.id, f);
                      setShown((s) => ({
                        ...s,
                        [f]: String((out as { value?: string }).value ?? ""),
                      }));
                    })
                  }
                >
                  {t(`one.show.${f}`)}
                </button>
              )}
            </div>
          ))}
          <p className="m-0 mt-2 text-[11.5px] text-muted">{t("one.contactNote")}</p>
        </section>
      ) : (
        <>
          <section className="rounded-xl border border-line bg-panel p-4" data-testid="store-side">
            <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
              {t("one.storeK")}
            </p>
            <strong className="mt-1 flex items-center gap-1.5 text-[14px]">
              <Icon name="storefront" size={14} className="text-muted" />
              {o.store?.slug ? (
                <Link
                  href={storeHref(o.store.slug)}
                  className="text-text no-underline hover:underline"
                >
                  {o.store?.name}
                </Link>
              ) : (
                o.store?.name
              )}
            </strong>
            {o.store?.handle ? (
              <span className="font-mono text-[11.5px] text-muted">
                {o.store.platform} · {o.store.handle}
              </span>
            ) : null}
            {o.store?.slug ? <StoreFactsLines slug={o.store.slug} /> : null}
          </section>
          <section className="rounded-xl border border-line bg-panel p-4" data-testid="my-data">
            <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
              {t("one.myDataK")}
            </p>
            <p className="m-0 mt-1 text-[12.5px]">{t("one.myDataText")}</p>
            {(o.contact_views ?? []).length > 0 ? (
              <ul className="m-0 mt-2 list-none p-0 text-[12px] text-muted">
                {(o.contact_views ?? []).map((v, i) => (
                  <li key={i}>
                    {t(`one.viewed.${v.field as "phone"}`)} ·{" "}
                    {new Date(v.at).toLocaleString(locale)}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </>
      )}

      <section className="rounded-xl border border-line bg-panel p-4">
        <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
          {t("one.problemK")}
        </p>
        <p className="m-0 mt-1 text-[12.5px]">
          {t(store ? "one.problemStore" : "one.problemBuyer")}
        </p>
        <Link
          href={`${ROUTES.newClaim}?about=${store ? "buyer" : "store"}`}
          className="mt-2 inline-block text-[13px] font-bold text-text"
        >
          {t("one.openDispute")} ›
        </Link>
      </section>
    </div>
  );

  return (
    <AppPage
      title={t("one.title")}
      titleLead={
        <button
          type="button"
          onClick={() => router.push(store ? dashboardHref("orders") : ROUTES.orders)}
          aria-label={t("one.back")}
          className="grid size-9 place-items-center rounded-full border border-line bg-transparent text-text"
        >
          <Icon name="arrowLeft" size={16} />
        </button>
      }
      titleExtra={
        <span className="flex items-center gap-3">
          <span className="font-mono text-[12.5px] text-muted">{o.reference}</span>
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-[12px] font-bold"
            data-testid="order-status"
          >
            <span aria-hidden className="size-1.5 rounded-full bg-red" />
            {(o.status_name as Record<string, string>)[locale] ?? o.status}
          </span>
        </span>
      }
      aside={side}
    >
      <div className="flex flex-col gap-4" data-testid="order">
        <article className="rounded-xl border border-line bg-panel p-4">
          <div className="flex items-start gap-3">
            <span className="size-20 shrink-0 overflow-hidden rounded-md">
              <ProductPhoto
                url={lines[0]?.photo?.thumb_url}
                seed={o.id}
                category={null}
                className="size-full"
              />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="m-0 font-display text-[22px]">
                {t(`${store ? "sentenceStore" : "sentence"}.${sentence}`)}
              </h2>
              <p className="m-0 text-[13px] text-muted">
                {lines.map((l) => `${l.quantity} × ${l.name}`).join(" · ")}
              </p>
              <p className="m-0 text-[12.5px] font-bold">
                {store ? `@${o.buyer?.nickname ?? ""}` : o.store?.name}
              </p>
            </div>
            <DayStub
              iso={o.expected_on}
              label={t(`stub.${sentence === "delivered" ? "delivered" : "expected"}`)}
            />
          </div>
          <div className="mt-4">
            <RouteLine order={like} times={times} />
          </div>
          <p className="m-0 mt-3 flex items-center gap-2 border-t border-line2 pt-3 text-[12.5px]">
            <Icon name="truck" size={14} />
            {o.tracking_number ? (
              <span className="font-mono">{o.tracking_number}</span>
            ) : (
              <span className="text-muted">{t("one.noTracking")}</span>
            )}
            {store && o.status === "shipped" ? (
              <TrackingFix orderId={o.id} onSaved={() => void load()} />
            ) : null}
          </p>
        </article>

        <section className="rounded-xl border border-red/50 bg-panel p-4" data-testid="todo">
          <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-red uppercase">
            {t("one.toYouK")}
          </p>
          {store ? storeTodo() : buyerTodo()}
          {notice ? (
            <p className="m-0 mt-2 text-[12.5px] text-red" role="alert">
              {notice}
            </p>
          ) : null}
        </section>

        {o.how_it_went && (like.received || o.how_it_went.shown) ? (
          <section className="rounded-xl border border-line bg-panel p-4" data-testid="how-it-went">
            <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
              {t("went.k")}
            </p>
            {o.how_it_went.shown ? (
              <p className="m-0 mt-1 text-[13.5px]">
                {t("went.both", {
                  mine: t(o.how_it_went.mine ? "went.yes" : "went.no"),
                  theirs: t(o.how_it_went.theirs ? "went.yes" : "went.no"),
                })}
              </p>
            ) : (
              <p className="m-0 mt-1 text-[13px] text-muted">{t("went.waiting")}</p>
            )}
          </section>
        ) : null}

        <section
          className="rounded-xl border border-line bg-panel p-4"
          data-testid="order-messages"
        >
          <div className="flex items-baseline gap-3">
            <h2 className="m-0 flex-1 font-display text-[17px] font-bold">
              {t("talk.title", {
                name: store ? `@${o.buyer?.nickname ?? "—"}` : (o.store?.name ?? ""),
              })}
            </h2>
            <span className="text-[12px] text-muted">{t("talk.kept")}</span>
          </div>
          <p className="m-0 mt-1 text-[13px] text-muted">{t("talk.text")}</p>
          {o.last_message ? (
            <OrderTalk
              orderId={o.id}
              them={store ? `@${o.buyer?.nickname ?? "—"}` : (o.store?.name ?? "")}
            />
          ) : null}
          <Button
            variant="secondary"
            className="mt-3"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const c = await openOrderConversation(o.id);
                router.push(`${ROUTES.messages}?c=${(c as { id: string }).id}`);
              })
            }
            data-testid="order-write"
          >
            <Icon name="chat" size={14} /> {t("talk.write")}
          </Button>
        </section>
        <div className="min-[1181px]:hidden">{side}</div>
      </div>
    </AppPage>
  );

  function buyerTodo() {
    if (o.can_cancel)
      return (
        <>
          <p className="m-0 mt-1 font-bold">{t("todo.cancelTitle")}</p>
          <p className="m-0 text-[13px] text-muted">{t("todo.cancelText")}</p>
          <Button
            variant="secondary"
            className="mt-2"
            disabled={busy}
            onClick={() => void act(() => cancelMine(o.id))}
            data-testid="cancel-order"
          >
            {t("todo.cancel")}
          </Button>
        </>
      );
    if (o.next_action === "answer_received")
      return (
        <>
          <p className="m-0 mt-1 font-bold">{t("todo.receivedTitle")}</p>
          <p className="m-0 text-[13px] text-muted">{t("todo.receivedText")}</p>
          <div className="mt-2 flex gap-2">
            <Button
              disabled={busy}
              onClick={() => void act(() => received(o.id))}
              data-testid="received-yes"
            >
              {t("todo.yesReceived")}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(() => notReceived(o.id))}
            >
              {t("todo.notReceived")}
            </Button>
          </div>
        </>
      );
    if (o.next_action === "answer_as_pictured")
      return (
        <>
          <p className="m-0 mt-1 font-bold">{t("todo.asPicturedTitle")}</p>
          <div className="mt-2 flex gap-2">
            <Button
              disabled={busy}
              onClick={() => void act(() => asPictured(o.id, true))}
              data-testid="as-pictured-yes"
            >
              {t("todo.yes")}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(() => asPictured(o.id, false))}
            >
              {t("todo.no")}
            </Button>
          </div>
        </>
      );
    if (o.status === "shipped" || o.status === "confirmed")
      return (
        <>
          <p className="m-0 mt-1 text-[13.5px]">{t(`todo.wait.${sentence}`)}</p>
          {o.another_day ? (
            <p className="m-0 mt-2 text-[13px] text-muted" data-testid="another-day-pending">
              {t("another.pending", {
                day: format.dateTime(new Date(`${o.another_day.day}T12:00:00`), {
                  weekday: "long",
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            </p>
          ) : (
            <AnotherDay orderId={o.id} onSent={() => void load()} />
          )}
        </>
      );
    if (o.buyer_answer === "received")
      return (
        <>
          <p className="m-0 mt-1 text-[13.5px]">{t(`todo.wait.${sentence}`)}</p>
          <ReviewBox orderId={o.id} />
        </>
      );
    return <p className="m-0 mt-1 text-[13.5px]">{t(`todo.wait.${sentence}`)}</p>;
  }

  function storeTodo() {
    const proposal = (o as { another_day?: { day: string; note: string | null } | null })
      .another_day;
    if (proposal && (o.status === "confirmed" || o.status === "shipped"))
      return (
        <>
          <DayProposal
            orderId={o.id}
            day={proposal.day}
            note={proposal.note}
            onDone={() => void load()}
          />
          {storeSteps()}
        </>
      );
    return storeSteps();
  }

  function storeSteps() {
    if (o.status === "shipped")
      return (
        <>
          <p className="m-0 mt-1 font-bold">{t("todo.shippedTitle")}</p>
          <p className="m-0 text-[13px] text-muted">{t("todo.shippedText")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={() => void act(() => storeAction(o.id, "delivered"))}
              data-testid="store-delivered"
            >
              {t("todo.delivered")}
            </Button>
            <select
              value={backReason}
              onChange={(e) => setBackReason(e.target.value as (typeof RETURN_REASONS)[number])}
              aria-label={t("todo.backWhy")}
              className="h-10 rounded-md border border-line bg-input px-2 text-[13px] text-text"
            >
              {RETURN_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(`back.${r}`)}
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void act(() => storeAction(o.id, "returned", { note: `reason: ${backReason}` }))
              }
              data-testid="store-returned"
            >
              {t("todo.cameBack")}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(() => refusedAtDoor(o.id))}
              data-testid="store-refused"
            >
              {t("todo.refused")}
            </Button>
          </div>
        </>
      );
    if (o.status === "pending_confirmation")
      return (
        <>
          <p className="m-0 mt-1 font-bold">{t("todo.confirmTitle")}</p>
          <p className="m-0 text-[13px] text-muted">{t("todo.confirmText")}</p>
          <div className="mt-2 flex gap-2">
            <Button
              disabled={busy}
              onClick={() => void act(() => storeAction(o.id, "confirm"))}
              data-testid="store-confirm"
            >
              {t("todo.confirm")}
            </Button>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as (typeof DECLINE_REASONS)[number])}
              aria-label={t("todo.declineWhy")}
              className="h-10 rounded-md border border-line bg-input px-2 text-[13px] text-text"
            >
              {DECLINE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(`decline.${r}`)}
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(() => storeAction(o.id, "decline", { reason }))}
            >
              {t("todo.decline")}
            </Button>
          </div>
        </>
      );
    if (o.status === "confirmed")
      return (
        <>
          <p className="m-0 mt-1 font-bold">{t("todo.shipTitle")}</p>
          <p className="m-0 text-[13px] text-muted">{t("todo.shipText")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              value={tracking}
              onChange={(e) => setTracking(e.target.value)}
              placeholder={t("todo.trackingPh")}
              aria-label={t("todo.trackingPh")}
              className="h-10 min-w-56 flex-1 rounded-md border border-line bg-input px-3 font-mono text-[13px] text-text"
              data-testid="tracking-input"
            />
            <Button
              disabled={busy}
              onClick={() =>
                void act(() => storeAction(o.id, "ship", { tracking_number: tracking || null }))
              }
              data-testid="store-ship"
            >
              {t("todo.ship")}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(() => storeAction(o.id, "delivered"))}
            >
              {t("todo.handedOver")}
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line2 pt-3">
            <select
              value={cancelReason}
              onChange={(e) =>
                setCancelReason(e.target.value as (typeof STORE_CANCEL_REASONS)[number])
              }
              aria-label={t("todo.cancelWhy")}
              className="h-9 rounded-md border border-line bg-input px-2 text-[13px] text-text"
            >
              {STORE_CANCEL_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(`storeCancel.${r}`)}
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(() => storeCancel(o.id, cancelReason))}
              data-testid="store-cancel"
            >
              {t("todo.storeCancel")}
            </Button>
          </div>
        </>
      );
    if (o.next_action === "answer_how_it_went")
      return (
        <>
          <p className="m-0 mt-1 font-bold">{t("todo.wentTitle")}</p>
          <div className="mt-2 flex gap-2">
            <Button
              disabled={busy}
              onClick={() => void act(() => wentWell(o.id, true))}
              data-testid="went-well-yes"
            >
              {t("todo.yes")}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(() => wentWell(o.id, false))}
            >
              {t("todo.aProblem")}
            </Button>
          </div>
        </>
      );
    return <p className="m-0 mt-1 text-[13.5px]">{t(`todo.waitStore.${sentence}`)}</p>;
  }
}

/** The order's "La boutique" card (drawing orders-desktop): the store's state and three facts kept by
 * TrustLinkTN (finished orders, reply time, "comme sur la photo"); never a score, never a label. */
function StoreFactsLines({ slug }: { slug: string }) {
  const t = useTranslations("orders.one.facts");
  const tiers = useTranslations("tiers");
  const [facts, setFacts] = useState<StoreFacts | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getStoreFacts(slug, c.signal).then(setFacts, () => undefined);
    return () => c.abort();
  }, [slug]);
  if (!facts) return null;
  const tier = facts.evidence_state as Tier;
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
    <div data-testid="store-facts">
      <p className="m-0 mt-1.5 flex items-center gap-1.5 text-[12.5px] text-muted">
        <span
          aria-hidden
          className="size-[7px] rounded-full"
          style={{ background: `var(${tierLook(tier).color})` }}
        />
        {tiers(`${tier}.label` as "resolved.label")}
      </p>
      <dl className="m-0 mt-2 text-[12.5px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 border-t border-line2 py-1.5">
            <dt className="text-muted">{k}</dt>
            <dd className="m-0 font-mono font-bold">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** "Corriger le numéro" (open question 27): the store fixes a mistyped tracking number while the
 * parcel is on its way; the order's history keeps the old and the new one. */
function TrackingFix({ orderId, onSaved }: { orderId: string; onSaved: () => void }) {
  const t = useTranslations("orders.one.fixTracking");
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ms-auto border-0 bg-transparent p-0 text-[12px] font-bold text-text underline"
        data-testid="tracking-fix"
      >
        {t("open")}
      </button>
    );
  return (
    <span className="ms-auto flex items-center gap-1.5">
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={t("aria")}
        maxLength={64}
        className="h-8 w-36 rounded-md border border-line bg-input px-2 font-mono text-[12px] text-text"
        data-testid="tracking-fix-input"
      />
      <button
        type="button"
        disabled={busy || !value.trim()}
        onClick={async () => {
          setBusy(true);
          await fixTracking(orderId, value.trim()).catch(() => undefined);
          setBusy(false);
          setOpen(false);
          onSaved();
        }}
        className="h-8 rounded-md border border-line-hi bg-transparent px-2.5 text-[12px] font-bold text-text disabled:opacity-50"
        data-testid="tracking-fix-save"
      >
        {t("save")}
      </button>
    </span>
  );
}

/** "Je ne serai pas là" (drawing orders-desktop): the buyer proposes another day; it goes to the
 * store as a message of the order, and the store moves the expected day itself. */
function AnotherDay({ orderId, onSent }: { orderId: string; onSent: () => void }) {
  const t = useTranslations("orders.another");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "failed">("idle");
  const [base] = useState(() => Date.now());
  const days = Array.from({ length: ANOTHER_DAY_MAX }, (_, i) => {
    const d = new Date(base + (i + 1) * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  if (state === "sent")
    return (
      <p className="m-0 mt-2 text-[13px] text-green" data-testid="another-day-sent">
        {t("sent")}
      </p>
    );
  if (!open)
    return (
      <Button
        variant="secondary"
        className="mt-2"
        onClick={() => setOpen(true)}
        data-testid="another-day"
      >
        {t("open")}
      </Button>
    );
  return (
    <div className="mt-2 flex flex-col gap-2" data-testid="another-day-form">
      <p className="m-0 text-[12.5px] text-muted">{t("lead")}</p>
      <div className="flex flex-wrap gap-1.5">
        {days.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={day === d}
            onClick={() => setDay(d)}
            className={
              day === d
                ? "h-8 rounded-full border border-text bg-text px-3 text-[12.5px] font-bold text-bg"
                : "h-8 rounded-full border border-line bg-transparent px-3 text-[12.5px] font-bold text-text"
            }
          >
            {format.dateTime(new Date(`${d}T12:00:00`), {
              weekday: "short",
              day: "2-digit",
              month: "2-digit",
            })}
          </button>
        ))}
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        placeholder={t("notePh")}
        aria-label={t("notePh")}
        className="h-9 rounded-md border border-line bg-input px-3 text-[13px] text-text"
      />
      <div className="flex gap-2">
        <Button
          disabled={!day || state === "busy"}
          onClick={async () => {
            if (!day) return;
            setState("busy");
            try {
              await anotherDay(orderId, day, note.trim());
              setState("sent");
              onSent();
            } catch {
              setState("failed");
            }
          }}
          data-testid="another-day-send"
        >
          {t("send")}
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          {t("cancel")}
        </Button>
      </div>
      {state === "failed" ? <p className="m-0 text-[12.5px] text-red-text">{t("failed")}</p> : null}
    </div>
  );
}

/** "Noter la boutique" (drawings orders-desktop and store-desktop): stars, "comme annoncé", a few
 * words, up to 3 photos (shown only once a moderator checked them). One review per order. */
function ReviewBox({ orderId }: { orderId: string }) {
  const t = useTranslations("orders.review");
  const [state, setState] = useState<"loading" | "none" | "done" | "open">("loading");
  const [stars, setStars] = useState(0);
  const [described, setDescribed] = useState<boolean | null>(null);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    myReview(orderId, c.signal).then(
      () => setState("done"),
      () => setState("none"),
    );
    return () => c.abort();
  }, [orderId]);
  if (state === "loading") return null;
  if (state === "done")
    return (
      <p className="m-0 mt-2 text-[13px] text-green" data-testid="review-done">
        {t("done")}
      </p>
    );
  if (state === "none")
    return (
      <Button
        variant="secondary"
        className="mt-2"
        onClick={() => setState("open")}
        data-testid="review-open"
      >
        {t("open")}
      </Button>
    );
  return (
    <div className="mt-2 flex flex-col gap-2" data-testid="review-form">
      <div role="radiogroup" aria-label={t("starsAria")} className="flex gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={stars === i}
            aria-label={t("starsN", { n: i })}
            onClick={() => setStars(i)}
            className="grid size-9 place-items-center rounded-md border border-line bg-transparent text-warn-text"
          >
            <Icon name="star" size={16} className={i <= stars ? "" : "opacity-25"} />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted">{t("described")}</span>
        {([true, false] as const).map((v) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={described === v}
            onClick={() => setDescribed(v)}
            className={
              described === v
                ? "h-8 rounded-full border border-text bg-text px-3 font-bold text-bg"
                : "h-8 rounded-full border border-line bg-transparent px-3 font-bold text-text"
            }
          >
            {v ? t("yes") : t("no")}
          </button>
        ))}
      </div>
      <textarea
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        placeholder={t("textPh")}
        aria-label={t("textPh")}
        className="rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text"
      />
      <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-[12.5px] font-bold text-text">
        <Icon name="image" size={14} />
        {t("photos", { n: photos.length })}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          disabled={photos.length >= 3}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const m = await uploadMedia(file);
              setPhotos((p) => [...p, m.id].slice(0, 3));
            } catch {
              setError(t("photoFailed"));
            }
          }}
        />
      </label>
      <p className="m-0 text-[11.5px] text-muted">{t("note")}</p>
      {error ? <p className="m-0 text-[12.5px] text-red-text">{error}</p> : null}
      <div>
        <Button
          disabled={busy || stars === 0 || described === null}
          onClick={async () => {
            if (described === null) return;
            setBusy(true);
            setError(null);
            try {
              await writeReview(orderId, {
                stars,
                as_described: described,
                text: text.trim(),
                photo_media_ids: photos,
              });
              setState("done");
            } catch {
              setError(t("failed"));
            } finally {
              setBusy(false);
            }
          }}
          data-testid="review-send"
        >
          {t("send")}
        </Button>
      </div>
    </div>
  );
}

/** The thread inside the order page (drawing orders-desktop, "Messages avec ..."): the newest
 * messages and the order's steps between them; writing happens on the Messages page. */
function OrderTalk({ orderId, them }: { orderId: string; them: string }) {
  const t = useTranslations("orders.talk");
  const format = useFormatter();
  const locale = useLocale();
  const [items, setItems] = useState<ThreadItem[] | null>(null);
  useEffect(() => {
    const c = new AbortController();
    orderThread(orderId, c.signal).then(
      (r) => setItems(r.items.slice(-8)),
      () => setItems([]),
    );
    return () => c.abort();
  }, [orderId]);
  if (!items?.length) return null;
  const when = (at: string) =>
    format.dateTime(new Date(at), {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  return (
    <ul className="m-0 mt-3 flex list-none flex-col gap-2.5 p-0" data-testid="order-thread">
      {items.map((it, i) =>
        it.type === "event" ? (
          <li key={`e${i}`} className="text-center font-mono text-[11px] text-faint">
            {(it.status_name as Record<string, string> | null)?.[locale] ?? it.status} ·{" "}
            {when(it.at)}
          </li>
        ) : (
          <li key={it.id} className="flex items-start gap-2.5 text-[13.5px]">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-panel2 font-mono text-[10px] font-bold">
              {it.mine
                ? t("meShort")
                : them.replace(/^@/, "").slice(0, 2).toUpperCase() || t("themShort")}
            </span>
            <span className="min-w-0">
              <span className="font-mono text-[11px] text-muted">
                <strong className={it.mine ? "font-sans text-text" : "font-sans text-red-text"}>
                  {it.mine ? t("me") : them || t("them")}
                </strong>{" "}
                {when(it.at)}
              </span>
              <span className="block [overflow-wrap:anywhere]">
                {it.removed ? <em className="text-muted">{t("removed")}</em> : (it.body ?? "")}
              </span>
            </span>
          </li>
        ),
      )}
    </ul>
  );
}

/** A day the buyer proposed ("Je ne serai pas là"): the store takes it, or sets another one; the
 * buyer is told the new expected day. */
function DayProposal({
  orderId,
  day,
  note,
  onDone,
}: {
  orderId: string;
  day: string;
  note: string | null;
  onDone: () => void;
}) {
  const t = useTranslations("orders.another");
  const format = useFormatter();
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const take = async (d: string) => {
    setBusy(true);
    await setExpected(orderId, d).catch(() => undefined);
    setBusy(false);
    onDone();
  };
  return (
    <div
      className="mb-3 rounded-md border border-warn-text/50 bg-warn-bg px-3 py-2.5 text-[13px]"
      data-testid="day-proposal"
    >
      <p className="m-0 font-bold">
        {t("proposed", {
          day: format.dateTime(new Date(`${day}T12:00:00`), {
            weekday: "long",
            day: "2-digit",
            month: "2-digit",
          }),
        })}
      </p>
      {note ? <p className="m-0 mt-0.5 text-muted">« {note} »</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy} onClick={() => void take(day)} data-testid="day-take">
          {t("take")}
        </Button>
        <input
          type="date"
          value={other}
          onChange={(e) => setOther(e.target.value)}
          aria-label={t("otherAria")}
          className="h-8 rounded-md border border-line bg-input px-2 text-[12.5px] text-text"
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || !other}
          onClick={() => void take(other)}
        >
          {t("setOther")}
        </Button>
      </div>
    </div>
  );
}
