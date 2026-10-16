"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Icon, Mono } from "@/components/ui";
import {
  ORDER_MESSAGE_FIELD_ID,
  OrderMessageBox,
  PayFirstNote,
  type OrderConversationRef,
} from "@/features/messages";
import { OrderProofs } from "@/features/proofs";
import { AppPage } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { ApiError, ApiErrorCode, useMe, type Tier } from "@/lib/api";
import { uploadMedia } from "@/lib/api/uploads";
import { RequireAuth } from "@/lib/auth/guard";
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
import { cn } from "@/lib/utils";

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
  confirmMine,
} from "../api";
import { ANOTHER_DAY_MAX, DECLINE_REASONS, RETURN_REASONS, STORE_CANCEL_REASONS } from "../data";
import {
  claimFromOrder,
  confirmedMoves,
  dayParts,
  sentenceOf,
  timeLeft,
  type ClaimAbout,
} from "../rules";
import { Kicker, MyReceipt, OrderNote, StoreReceipt, useLeftWords, useNow } from "./extras";
import { DayStub, RouteLine, useStamp } from "./parts";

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
  const stamp = useStamp();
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
  const tiers = useTranslations("tiers");
  const [today] = useState(() => new Date());
  // the time left before an unconfirmed Marché order cancels itself (`confirm_by`), live
  const now = useNow();
  const leftWords = useLeftWords();
  // The store's facts kept by TrustLinkTN: its state beside its name, and the "La boutique" lines.
  const facts = useStoreFacts(!store && order ? ((order as MyOrder).store?.slug ?? null) : null);

  const load = useCallback(
    (signal?: AbortSignal) =>
      (store ? getStore(id, signal) : getMine(id, signal)).then(
        (o) => setOrder(o as Order),
        (e: unknown) => {
          if (signal?.aborted) return;
          if (!store && isStore && e instanceof ApiError && e.code === ApiErrorCode.notFound)
            router.replace(storeOrderHref(id));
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
  // An answer that says something went wrong continues into the claim window, which reads the
  // order and fills the claim in (the draft the answer returns is the same order's facts).
  const toClaim = (run: () => Promise<unknown>, about: ClaimAbout) =>
    void act(async () => {
      await run();
      router.push(claimFromOrder(id, about));
    });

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
  // An order the store typed in its order book names nobody to the store (the number it typed is
  // not tied to an account here): "client · hors Marché", like the board, never a bare "@".
  const buyerName = o.buyer?.nickname ? `@${o.buyer.nickname}` : t("one.bookBuyer");
  const times: Record<string, string | null> = {};
  for (const s of o.steps ?? []) times[s.status] = s.at;
  if (o.buyer_answer === "received") times.received = o.last_event?.at ?? null;
  const lines = o.lines ?? [];
  const total = formatDinars(o.total, locale);
  const statusName = (o.status_name as Record<string, string>)[locale] ?? o.status;
  // The expected day in words (drawing: "arrive demain"); none when it is unknown or past.
  const dueIn = (() => {
    const d = dayParts(o.expected_on);
    if (!d) return null;
    const base = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
    const n = Math.round((d.date.getTime() - base.getTime()) / 86_400_000);
    if (n < 0) return null;
    if (n === 0) return t("one.when.today");
    if (n === 1) return t("one.when.tomorrow");
    return t("one.when.on", {
      day: format.dateTime(d.date, { weekday: "long", day: "numeric", month: "long" }),
    });
  })();
  const heading =
    !store && sentence === "shipped" && dueIn
      ? t("one.arrives", { when: dueIn })
      : t(`${store ? "sentenceStore" : "sentence"}.${sentence}`);
  // The day on the parcel label: red while it moves, amber when the buyer must answer.
  const stub =
    sentence === "delivered"
      ? { label: t("stub.delivered"), tone: "warn" as const, iso: o.expected_on }
      : sentence === "shipped"
        ? { label: t("stub.arrives"), tone: "red" as const, iso: o.expected_on }
        : sentence === "received"
          ? {
              label: t("stub.received"),
              tone: "faint" as const,
              iso: times.received ?? o.expected_on,
            }
          : { label: t("stub.expected"), tone: "faint" as const, iso: o.expected_on };
  const dot =
    o.status === "shipped" || o.status === "confirmed"
      ? "bg-blue"
      : o.status === "delivered"
        ? "bg-amber"
        : like.received || o.status === "received"
          ? "bg-mint"
          : "bg-faint";
  // The buyer's parcel is on its way: get the amount ready (drawing: "PRÉPAREZ").
  const prepare = !store && o.status === "shipped" && !o.next_action;
  const urgent = store
    ? ["pending_confirmation", "confirmed", "shipped"].includes(o.status) || !!o.next_action
    : prepare || !!o.next_action || !!o.can_cancel;
  const tierLabel = facts
    ? tiers(`${facts.evidence_state as Tier}.label` as "resolved.label")
    : null;
  // "Écrire un message": the message box is on this page (drawing: it takes the focus); without it
  // (a closed conversation) the conversation opens in Messages
  const write = () => {
    const field = document.getElementById(ORDER_MESSAGE_FIELD_ID);
    if (field) return field.focus();
    void act(async () => {
      const c = await openOrderConversation(o.id);
      router.push(`${ROUTES.messages}?c=${(c as { id: string }).id}`);
    });
  };
  const oneProduct = lines.length === 1 && lines[0].quantity === 1;
  // The right column; on screens without it (the frame hides it below 1181px) it ends the page.
  const side = (
    <div className="flex flex-col gap-[18px]">
      <section
        className="relative rounded-lg border border-line bg-panel ps-[17px] pe-3.5 pt-[13px] pb-3"
        style={{ boxShadow: "inset 3px 0 0 var(--red)" }}
      >
        <h2 className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-red-text uppercase">
          {t(store ? "one.toCollect" : "toCourier")}
        </h2>
        <div className="mt-2 flex items-center gap-2">
          <PriceTag amount={total} unit={t("dt")} />
          <span className="text-[12.5px] text-muted">{t("one.atDelivery")}</span>
        </div>
        <dl className="m-0 mt-0.5 text-[13px]">
          <div className="mt-2 flex justify-between gap-2.5">
            <dt className="text-muted">{t(oneProduct ? "one.product" : "one.products")}</dt>
            <dd className="m-0 font-mono font-semibold">
              {formatDinars(o.subtotal ?? Number(o.total) - Number(o.fee ?? 0), locale)} {t("dt")}
            </dd>
          </div>
          <div className="mt-2 flex justify-between gap-2.5">
            <dt className="text-muted">{t("one.delivery")}</dt>
            <dd className="m-0 font-mono font-semibold">
              {formatDinars(o.fee ?? 0, locale)} {t("dt")}
            </dd>
          </div>
        </dl>
        <p className="m-0 mt-2.5 border-t border-line2 pt-[9px] text-[12px] leading-[1.45] text-faint">
          {t("one.noMoneyHere")}
        </p>
      </section>

      {store ? (
        <section className="px-1" data-testid="buyer-side">
          <Kicker>{t("one.buyerK")}</Kicker>
          {o.buyer?.nickname ? (
            // her record opens inside this order (the page reads `?order=`; each display logged)
            <Link
              href={`${profileHref(o.buyer.nickname)}?order=${encodeURIComponent(o.id)}`}
              className="mt-2.5 block text-[14px] font-bold text-text no-underline hover:underline"
              data-testid="buyer-profile-link"
            >
              @{o.buyer.nickname}
            </Link>
          ) : (
            <strong className="mt-2.5 block text-[14px]" data-testid="buyer-book">
              {buyerName}
            </strong>
          )}
          {o.buyer_record ? (
            <dl className="m-0 mt-1 text-[13px]">
              {(
                [
                  ["record.received", o.buyer_record.orders_received],
                  ["record.returned", o.buyer_record.orders_returned],
                  ["record.notPickedUp", o.buyer_record.not_picked_up],
                ] as const
              ).map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-2.5 border-b border-line2 py-[7px]"
                >
                  <dt className="text-muted">{t(k)}</dt>
                  <dd className="m-0 font-bold">{v}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="m-0 mt-[9px] text-[12.5px] leading-normal text-muted">
              {t("record.afterConfirm")}
            </p>
          )}
          <div className="mt-[18px]">
            <Kicker>{t("one.toDeliver")}</Kicker>
          </div>
          {(["phone", "address"] as const).map((f) => (
            <div key={f} className="mt-[9px] flex items-center gap-2.5 text-[13px]">
              <Icon name={f === "phone" ? "phone" : "mapPin"} size={15} className="text-muted" />
              {shown[f] ? (
                f === "phone" ? (
                  // "+216 23 510 102", grouped like the masked form, left to right on /ar
                  <Mono className="text-[12.5px]" data-testid="contact-phone">
                    {parseTunisianPhone(shown.phone ?? "")?.display ?? shown.phone}
                  </Mono>
                ) : (
                  <span className="font-mono text-[12.5px]" data-testid="contact-address">
                    {shown.address}
                  </span>
                )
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
          <p className="m-0 mt-[9px] text-[12px] leading-normal text-faint">
            {t("one.contactNote")}
          </p>
          {["confirmed", "shipped", "delivered"].includes(o.status) ? (
            <div className="mt-[18px]">
              <StoreReceipt orderId={o.id} number={o.receipt_number ?? null} />
            </div>
          ) : null}
          <div className="mt-[18px]">
            <OrderNote key={o.id} orderId={o.id} note={o.note ?? null} />
          </div>
        </section>
      ) : (
        <>
          <section className="px-1" data-testid="store-side">
            <Kicker>{t("one.storeK")}</Kicker>
            <div className="mt-2.5 flex items-center gap-2.5">
              <span
                aria-hidden
                className="grid size-[34px] shrink-0 place-items-center rounded-tile bg-avatar font-display text-[11px] font-bold text-avatar-text"
              >
                {initials(o.store?.name ?? "")}
              </span>
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-[14px]">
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
                {facts ? (
                  <span className="flex items-center gap-1.5 text-[12.5px] text-muted">
                    <span
                      aria-hidden
                      className="size-[7px] rounded-full"
                      style={{ background: `var(${tierLook(facts.evidence_state as Tier).color})` }}
                    />
                    {tierLabel}
                  </span>
                ) : null}
              </div>
            </div>
            {facts ? <StoreFactsLines facts={facts} /> : null}
          </section>
          <section className="px-1" data-testid="my-data">
            <Kicker>{t("one.myDataK")}</Kicker>
            {(["phone", "address"] as const).map((f) => (
              <p key={f} className="m-0 mt-[9px] flex items-center gap-2.5">
                <Icon name={f === "phone" ? "phone" : "mapPin"} size={15} className="text-muted" />
                <span className="font-mono text-[12.5px]">
                  {f === "phone"
                    ? t("one.yourPhone")
                    : o.delivery?.city
                      ? t("one.yourAddressIn", { city: o.delivery.city })
                      : t("one.yourAddress")}
                </span>
              </p>
            ))}
            <p className="m-0 mt-[9px] text-[12px] leading-normal text-faint">
              {t("one.myDataText", { store: o.store?.name ?? "" })}
            </p>
            {(o.contact_views ?? []).length > 0 ? (
              <ul className="m-0 mt-1.5 list-none p-0 text-[12px] text-faint">
                {(o.contact_views ?? []).map((v, i) => {
                  const at = stamp(v.at);
                  return (
                    <li key={i}>
                      {t(`one.viewed.${v.field as "phone"}`)} · {at.day} · {at.time}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
          {o.receipt_number ? (
            <MyReceipt orderId={o.id} number={o.receipt_number} store={o.store?.name ?? ""} />
          ) : null}
        </>
      )}

      {/* "Mes preuves" for this order: private to each side (the proof locker) */}
      <OrderProofs orderId={o.id} side={store ? "store" : "buyer"} status={o.status} />

      <section className="px-1">
        <Kicker>{t("one.problemK")}</Kicker>
        <p className="m-0 mt-[9px] text-[12.5px] leading-normal text-muted">
          {t(store ? "one.problemStore" : "one.problemBuyer")}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] font-bold">
          <button
            type="button"
            disabled={busy}
            onClick={write}
            className="h-8 border-0 bg-transparent p-0 font-bold text-text hover:underline"
          >
            {t("talk.write")}
          </button>
          <Link
            href={claimFromOrder(o.id, store ? "buyer" : "store")}
            className="text-text hover:underline"
            data-testid="order-open-dispute"
          >
            {t("one.openDispute")} ›
          </Link>
        </div>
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
          title={t("one.back")}
          className="my-1 grid size-10 shrink-0 place-items-center rounded-tile border border-line bg-transparent text-text hover:bg-panel2"
        >
          <Icon name="arrowLeft" size={17} strokeWidth={2.4} />
        </button>
      }
      titleExtra={
        <span className="flex items-center gap-3">
          <span className="font-mono text-[13px] text-faint">{o.reference}</span>
          <span
            className="inline-flex h-7 items-center gap-[5px] rounded-[7px] border border-line px-2 text-[12.5px] font-bold whitespace-nowrap text-text"
            data-testid="order-status"
          >
            <span aria-hidden className={cn("size-2 rounded-full", dot)} />
            {statusName}
          </span>
        </span>
      }
      aside={side}
    >
      <div className="mt-[18px] flex flex-col gap-4" data-testid="order">
        <article className="relative overflow-hidden rounded-[22px] border border-line bg-panel">
          <div className="flex items-stretch gap-4 px-5 pt-[18px]">
            <span className="size-[92px] shrink-0 overflow-hidden rounded-xl">
              <ProductPhoto
                url={lines[0]?.photo?.thumb_url}
                seed={o.id}
                category={null}
                className="size-full"
              />
            </span>
            <div className="min-w-0 flex-1 self-center">
              <h2 className="m-0 font-display text-[26px] leading-[1.15] font-bold tracking-[-0.02em]">
                {heading}
              </h2>
              <p className="m-0 mt-1.5 text-[14px] text-muted">
                {lines.map((l, i) => (
                  <span key={l.id ?? i}>
                    {i > 0 ? " · " : null}
                    {l.product_id ? (
                      <Link
                        href={productHref(l.product_id)}
                        className="text-muted underline decoration-line-hi underline-offset-[3px] hover:text-text"
                      >
                        {`${l.quantity} × ${l.name}`}
                      </Link>
                    ) : (
                      `${l.quantity} × ${l.name}`
                    )}
                  </span>
                ))}
              </p>
              <p className="m-0 mt-1 flex items-center gap-1.5 text-[13px] text-muted">
                <strong className="text-text">
                  {store && o.buyer?.nickname ? (
                    <Link
                      href={`${profileHref(o.buyer.nickname)}?order=${encodeURIComponent(o.id)}`}
                      className="text-text no-underline hover:underline"
                    >
                      @{o.buyer.nickname}
                    </Link>
                  ) : store ? (
                    buyerName
                  ) : (
                    o.store?.name
                  )}
                </strong>
                {!store && tierLabel ? <span>· {tierLabel}</span> : null}
              </p>
            </div>
            <DayStub iso={stub.iso} label={stub.label} tone={stub.tone} big />
          </div>
          <div className="mx-5 mt-[22px]">
            <RouteLine order={like} times={times} big due={o.expected_on} />
          </div>
          <div className="mt-4 flex items-center gap-2.5 border-t border-line2 py-[11px] ps-5 pe-4">
            <Icon name="truck" size={17} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              {o.tracking_number ? (
                <>
                  <span className="block truncate text-[13.5px] font-bold">{statusName}</span>
                  <span className="block text-[12px] text-muted">
                    {o.delivery_company ? `${o.delivery_company} · ` : null}
                    <span className="font-mono">{t("one.trackNo", { n: o.tracking_number })}</span>
                    {o.last_event?.at
                      ? ` · ${format.dateTime(new Date(o.last_event.at), {
                          weekday: "short",
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}`
                      : null}
                    {` · ${t("one.trackBy")}`}
                  </span>
                </>
              ) : (
                <>
                  <span className="block text-[13.5px] font-bold">{t("one.noTrackingK")}</span>
                  <span className="block text-[12px] text-muted">{t("one.noTracking")}</span>
                </>
              )}
            </span>
            {store && o.status === "shipped" ? (
              <TrackingFix orderId={o.id} onSaved={() => void load()} />
            ) : null}
          </div>
        </article>

        <section
          className={cn(
            "rounded-xl border bg-panel px-[18px] py-4",
            urgent ? "border-line-hi" : "border-line",
          )}
          style={urgent ? { boxShadow: "inset 3px 0 0 var(--red)" } : undefined}
          data-testid="todo"
        >
          <p
            className={cn(
              "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] uppercase",
              urgent ? "text-red-text" : "text-faint",
            )}
          >
            {prepare ? t("one.prepareK") : t("one.toYouK")}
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

        <section className="mt-2.5" data-testid="order-messages">
          <div className="flex items-end justify-between gap-3 border-b border-line2 pb-2.5">
            <h2 className="m-0 font-display text-[19px] font-bold tracking-[-0.01em]">
              {t("talk.title", {
                name: store
                  ? o.buyer?.nickname
                    ? `@${o.buyer.nickname}`
                    : t("talk.bookName")
                  : (o.store?.name ?? ""),
              })}
            </h2>
            <span className="text-[12px] text-faint">{t("talk.kept")}</span>
          </div>
          <OrderTalk
            orderId={o.id}
            store={store}
            // an order-book buyer has no name here: the messages say "L'autre partie"
            them={store ? (o.buyer?.nickname ? `@${o.buyer.nickname}` : "") : (o.store?.name ?? "")}
            // An order-book order has a conversation when its buyer has an account: the server
            // decides, and the box says so when the number has none (409 buyer_without_account).
            hasMessages={!!o.last_message}
          />
        </section>
        <div className="min-[1181px]:hidden">{side}</div>
      </div>
    </AppPage>
  );

  function buyerTodo() {
    if (o.next_action === "confirm")
      return (
        <div data-testid="confirm-mine-box">
          <p className={TODO_TITLE}>{t("todo.typed.title", { store: o.store?.name ?? "" })}</p>
          <p className={TODO_TEXT}>{t("todo.typed.text")}</p>
          <div className="mt-3.5 flex flex-wrap items-center gap-3">
            <Button
              disabled={busy}
              onClick={() => void act(() => confirmMine(o.id))}
              data-testid="confirm-mine"
            >
              {t("todo.typed.button")}
            </Button>
            <span className="text-[13px] text-muted">{t("todo.typed.notMine")}</span>
          </div>
        </div>
      );
    const left = timeLeft(o.confirm_by, now);
    if (o.can_cancel)
      return (
        <>
          <p className={TODO_TITLE}>{t("todo.cancelTitle")}</p>
          {left ? (
            <p className={cn(TODO_TEXT, "flex items-center gap-1.5")} data-testid="confirm-left">
              <Icon name="timer" size={15} className="shrink-0 text-warn-text" />
              {left.past
                ? t("todo.left.storePast")
                : t("todo.left.storeHas", { left: leftWords(left) })}
            </p>
          ) : null}
          <p className={TODO_TEXT}>{t("todo.cancelText")}</p>
          <Button
            variant="secondary"
            className="mt-3.5"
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
          <p className={TODO_TITLE}>{t("todo.receivedTitle")}</p>
          <p className={TODO_TEXT}>{t("todo.receivedText")}</p>
          <div className="mt-3.5 flex gap-2">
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
              onClick={() => toClaim(() => notReceived(o.id), "store")}
              data-testid="received-no"
            >
              {t("todo.notReceived")}
            </Button>
          </div>
        </>
      );
    if (o.next_action === "answer_as_pictured")
      return (
        <>
          <p className={TODO_TITLE}>{t("todo.asPicturedTitle")}</p>
          <div className="mt-3.5 flex gap-2">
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
              onClick={() => toClaim(() => asPictured(o.id, false), "store")}
              data-testid="as-pictured-no"
            >
              {t("todo.no")}
            </Button>
          </div>
        </>
      );
    if (o.status === "shipped" || o.status === "confirmed")
      return (
        <>
          {prepare ? (
            <>
              <p className={TODO_TITLE}>
                {t("one.prepareTitle", { total, when: dueIn ?? t("one.when.atDelivery") })}
              </p>
              <p className={TODO_TEXT}>{t("one.prepareText")}</p>
            </>
          ) : (
            <p className={TODO_TITLE}>{t(`todo.wait.${sentence}`)}</p>
          )}
          {o.another_day ? (
            <p className="m-0 mt-2.5 text-[13.5px] text-muted" data-testid="another-day-pending">
              {t("another.pending", {
                day: format.dateTime(new Date(`${o.another_day.day}T12:00:00`), {
                  weekday: "long",
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            </p>
          ) : (
            <div className="mt-1.5">
              <AnotherDay orderId={o.id} onSent={() => void load()} />
            </div>
          )}
        </>
      );
    if (o.buyer_answer === "received")
      return (
        <>
          <p className={TODO_TITLE}>{t(`todo.wait.${sentence}`)}</p>
          <ReviewBox orderId={o.id} />
        </>
      );
    return <p className={TODO_TITLE}>{t(`todo.wait.${sentence}`)}</p>;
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
    if (o.status === "pending_confirmation") {
      const left = timeLeft(o.confirm_by, now);
      return (
        <>
          <p className="m-0 mt-1 font-bold">{t("todo.confirmTitle")}</p>
          <p
            className="m-0 flex items-center gap-1.5 text-[13px] text-muted"
            data-testid={left ? "confirm-left" : undefined}
          >
            {left ? <Icon name="timer" size={14} className="shrink-0 text-warn-text" /> : null}
            {left
              ? left.past
                ? t("todo.left.youPast")
                : t("todo.left.youHave", { left: leftWords(left) })
              : t("todo.confirmText")}
          </p>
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
    }
    if (o.status === "confirmed") {
      // the buttons follow the moves the API allows and the delivery mode (open question 26):
      // "Remis au livreur" only when a carrier takes the parcel
      const mode = o.delivery?.mode ?? null;
      const moves = confirmedMoves(o.actions ?? [], mode);
      const kind = mode === "pickup" ? "pickup" : mode === "own" ? "own" : null;
      return (
        <>
          <p className="m-0 mt-1 font-bold">
            {kind ? t(`todo.mode.${kind}.title`) : t("todo.shipTitle")}
          </p>
          <p className="m-0 text-[13px] text-muted">
            {kind ? t(`todo.mode.${kind}.text`) : t("todo.shipText")}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {moves.ship ? (
              <>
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
              </>
            ) : null}
            {moves.handOver ? (
              <Button
                variant={moves.ship ? "secondary" : "primary"}
                disabled={busy}
                onClick={() => void act(() => storeAction(o.id, "delivered"))}
                data-testid="store-handed-over"
              >
                {moves.handOver === "to_buyer" ? t("todo.handedToBuyer") : t("todo.handedOver")}
              </Button>
            ) : null}
            {moves.notPickedUp ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void act(() => storeAction(o.id, "not-picked-up"))}
                data-testid="store-not-picked-up"
              >
                {t("todo.notPickedUp")}
              </Button>
            ) : null}
          </div>
          {moves.pickupWaits ? (
            <p className="m-0 mt-2 text-[12.5px] text-muted" data-testid="pickup-waits">
              {t("todo.mode.pickup.wait")}
            </p>
          ) : null}
          {moves.cancel ? (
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
          ) : null}
        </>
      );
    }
    // the store's view: its own next actions (the buyer's and the store's codes differ)
    if ((o.next_action as string | null | undefined) === "answer_how_it_went")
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
              onClick={() => toClaim(() => wentWell(o.id, false), "buyer")}
              data-testid="went-well-no"
            >
              {t("todo.aProblem")}
            </Button>
          </div>
        </>
      );
    if (o.status === "refused" || o.status === "returned")
      // the parcel came back: a claim about the buyer, or about the delivery company that carried
      // it, starts from this order (the claim window fills it in)
      return (
        <>
          <p className="m-0 mt-1 text-[13.5px]">{t(`todo.waitStore.${sentence}`)}</p>
          <p className="m-0 mt-1 text-[12.5px] leading-normal text-muted">{t("todo.reportNote")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              href={claimFromOrder(o.id, "buyer")}
              className="inline-flex h-9 items-center rounded-md border border-line-hi px-3 text-[13px] font-bold text-text no-underline hover:bg-panel2"
              data-testid="report-buyer"
            >
              {t("todo.reportBuyer")}
            </Link>
            {o.tracking?.carrier_code ? (
              <Link
                href={claimFromOrder(o.id, "company")}
                className="inline-flex h-9 items-center rounded-md border border-line-hi px-3 text-[13px] font-bold text-text no-underline hover:bg-panel2"
                data-testid="report-company"
              >
                {t("todo.reportCompany")}
              </Link>
            ) : null}
          </div>
        </>
      );
    return <p className="m-0 mt-1 text-[13.5px]">{t(`todo.waitStore.${sentence}`)}</p>;
  }
}

/** The title and the text of "what to do now" (drawing orders-desktop: 19px title, 14px text). */
const TODO_TITLE = "m-0 mt-1.5 font-display text-[19px] font-bold tracking-[-0.01em]";
const TODO_TEXT = "m-0 mt-1 text-[14px] leading-[1.55] text-muted";

/** Two letters for a name's avatar ("Atelier Bois Sousse" → "AB"). */
function initials(name: string): string {
  const words = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "").slice(0, 2).toUpperCase();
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
    <dl className="m-0 mt-1 text-[13px]" data-testid="store-facts">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-2.5 border-b border-line2 py-[7px]">
          <dt className="text-muted">{k}</dt>
          <dd className="m-0 text-end font-bold">{v}</dd>
        </div>
      ))}
    </dl>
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

/** How often an open order looks for new messages (paused while the tab is hidden). */
const TALK_POLL_MS = 15_000;

/** The thread inside the order page (drawing orders-desktop, "Messages avec ..."): the newest
 * messages and the order's steps between them, then the message box (`OrderMessageBox` of
 * `@/features/messages`: the same conversation and guards as the Messages page). A store's
 * message asking to be paid first carries its warning for the buyer. */
function OrderTalk({
  orderId,
  them,
  store,
  hasMessages,
}: {
  orderId: string;
  them: string;
  store: boolean;
  /** The order already has a message (else the first one opens the conversation). */
  hasMessages: boolean;
}) {
  const t = useTranslations("orders.talk");
  const format = useFormatter();
  const locale = useLocale();
  const [thread, setThread] = useState<{
    conversation: OrderConversationRef | null;
    items: ThreadItem[];
  } | null>(hasMessages ? null : { conversation: null, items: [] });
  const convId = thread?.conversation?.id ?? null;
  const load = useCallback(
    (signal?: AbortSignal, knownId?: string | null) =>
      orderThread(orderId, signal, knownId).then(
        (r) => setThread({ conversation: r.conversation, items: r.items.slice(-8) }),
        () => {
          if (!signal?.aborted) setThread((th) => th ?? { conversation: null, items: [] });
        },
      ),
    [orderId],
  );
  useEffect(() => {
    if (!hasMessages) return;
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [hasMessages, load]);
  // the other side's answers while the page is open, once there is a conversation
  useEffect(() => {
    if (!convId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(undefined, convId);
    }, TALK_POLL_MS);
    return () => window.clearInterval(timer);
  }, [convId, load]);

  // drawing orders-desktop: "30/09 · 10:14" on a message, "mar. 29/09 21:40" on a step
  const when = (at: string, weekday?: boolean) => {
    const d = new Date(at);
    const day = format.dateTime(d, {
      ...(weekday ? { weekday: "short" as const } : {}),
      day: "2-digit",
      month: "2-digit",
    });
    const time = format.dateTime(d, { hour: "2-digit", minute: "2-digit" });
    return weekday ? `${day} ${time}` : `${day} · ${time}`;
  };
  const items = thread?.items ?? [];
  return (
    <>
      {items.length ? (
        <ul className="m-0 mt-1.5 flex list-none flex-col p-0" data-testid="order-thread">
          {items.map((it, i) =>
            it.type === "event" ? (
              <li
                key={`e${i}`}
                className="flex items-center gap-2.5 pt-2.5 pb-0.5 text-[12px] text-faint"
              >
                <span
                  aria-hidden
                  className="h-px flex-1 bg-[linear-gradient(90deg,transparent,var(--line))]"
                />
                {(it.status_name as Record<string, string> | null)?.[locale] ?? it.status} ·{" "}
                {when(it.at, true)}
                <span
                  aria-hidden
                  className="h-px flex-1 bg-[linear-gradient(90deg,var(--line),transparent)]"
                />
              </li>
            ) : (
              <li key={it.id} className="flex gap-[11px] pt-3 pb-1" data-testid="order-message">
                {/* the store's square avatar, the buyer's round one (drawing orders-desktop) */}
                <span
                  aria-hidden
                  className={cn(
                    "grid size-[34px] shrink-0 place-items-center font-display font-bold",
                    it.mine === store
                      ? "rounded-tile bg-avatar text-[11px] text-avatar-text"
                      : it.mine
                        ? "rounded-full bg-red text-[12px] text-white"
                        : "rounded-full border border-line bg-input text-[12px] text-text",
                  )}
                >
                  {it.mine ? t("meShort") : initials(them) || t("themShort")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-[7px]">
                    <strong
                      className={cn(
                        "text-[13.5px]",
                        it.mine === store ? "text-seller" : "text-buyer",
                      )}
                    >
                      {it.mine ? t("me") : them || t("them")}
                    </strong>
                    <span className="font-mono text-[11px] text-faint">{when(it.at)}</span>
                  </span>
                  {/* a message keeps its own direction (French words on the Arabic page) */}
                  <span
                    dir="auto"
                    className="mt-0.5 block text-[14.5px] leading-[1.55] [overflow-wrap:anywhere]"
                  >
                    {it.removed ? <em className="text-muted">{t("removed")}</em> : (it.body ?? "")}
                  </span>
                  {!it.mine && it.pay_first && !store ? (
                    <PayFirstNote className="mt-[7px]" />
                  ) : null}
                </span>
              </li>
            ),
          )}
        </ul>
      ) : null}
      {thread ? (
        <OrderMessageBox
          orderId={orderId}
          side={store ? "store" : "buyer"}
          conversation={thread.conversation}
          placeholder={t(store ? "phStore" : "ph")}
          hint={t("hint")}
          onSent={(item, id) =>
            setThread((th) => ({
              conversation: th?.conversation ?? {
                id,
                closed: false,
                can_write: true,
                closes_at: null,
              },
              items: [...(th?.items ?? []), item],
            }))
          }
        />
      ) : null}
      {convId ? (
        <Link
          href={`${ROUTES.messages}?c=${convId}`}
          className="mt-2 inline-block text-[12.5px] font-bold text-muted hover:text-text"
          data-testid="order-open-messages"
        >
          {t("open")} ›
        </Link>
      ) : null}
    </>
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
