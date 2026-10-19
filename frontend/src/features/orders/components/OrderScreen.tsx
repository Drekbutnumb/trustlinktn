"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useReducer, useState } from "react";

import { ProductPhoto } from "@/components/brand";
import { Icon } from "@/components/ui";
import { ORDER_MESSAGE_FIELD_ID } from "@/features/messages";
import { AppPage } from "@/features/shell";
import { Link, useRouter } from "@/i18n";
import { ApiError, ApiErrorCode, useMe, type Tier } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { formatDinars } from "@/lib/money";
import { dashboardHref, productHref, profileHref, ROUTES, storeOrderHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getMine, getStore, openOrderConversation, type MyOrder } from "../api";
import { ORDER_UI, orderUiReducer, orderView, type DotTone } from "../flow";
import { claimFromOrder, type ClaimAbout } from "../rules";
import { useNow } from "./extras";
import { BuyerTodo } from "./order/BuyerTodo";
import { OrderSide, useStoreFacts } from "./order/OrderSide";
import { OrderTalk } from "./order/OrderTalk";
import { StoreTodo } from "./order/StoreTodo";
import type { FullOrder, Order, OrderDeps } from "./order/types";
import { TrackingFix } from "./order/widgets";
import { DayStub, RouteLine } from "./parts";

const DOT: Record<DotTone, string> = {
  blue: "bg-blue",
  amber: "bg-amber",
  mint: "bg-mint",
  faint: "bg-faint",
};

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
  const [ui, dispatch] = useReducer(orderUiReducer, ORDER_UI);
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  const format = useFormatter();
  const tiers = useTranslations("tiers");
  const [today] = useState(() => new Date());
  const now = useNow();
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
    dispatch({ type: "start" });
    try {
      await run();
      await load();
      dispatch({ type: "done" });
    } catch (e) {
      dispatch({
        type: "failed",
        notice:
          e instanceof ApiError && errors.has(e.code as never)
            ? errors(e.code as never)
            : t("one.failed"),
      });
    }
  };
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

  const o = order as FullOrder;
  const view = orderView(o, store, today);
  const { like, sentence, times, stub, urgent, prepare } = view;
  const deps: OrderDeps = {
    o,
    view,
    busy: ui.busy,
    act,
    toClaim,
    reload: () => void load(),
  };
  const buyerName = o.buyer?.nickname
    ? `@${o.buyer.nickname}`
    : t("one.bookBuyer", { tail: o.buyer_phone_tail ?? "•••" });
  const lines = o.lines ?? [];
  const total = formatDinars(o.total, locale);
  const statusName = (o.status_name as Record<string, string>)[locale] ?? o.status;
  const dueIn =
    view.dueDays === null
      ? null
      : view.dueDays === 0
        ? t("one.when.today")
        : view.dueDays === 1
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
  const tierLabel = facts
    ? tiers(`${facts.evidence_state as Tier}.label` as "resolved.label")
    : null;
  const write = () => {
    const field = document.getElementById(ORDER_MESSAGE_FIELD_ID);
    if (field) return field.focus();
    void act(async () => {
      const c = await openOrderConversation(o.id);
      router.push(`${ROUTES.messages}?c=${(c as { id: string }).id}`);
    });
  };
  const side = (
    <OrderSide
      deps={deps}
      store={store}
      facts={facts}
      tierLabel={tierLabel}
      buyerName={buyerName}
      shown={ui.shown}
      onShown={(field, value) => dispatch({ type: "shown", field, value })}
      onWrite={write}
    />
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
            <span aria-hidden className={cn("size-2 rounded-full", DOT[view.dot])} />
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
            <DayStub iso={stub.iso} label={t(`stub.${stub.label}`)} tone={stub.tone} big />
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
          {store ? (
            <StoreTodo
              deps={deps}
              now={now}
              tracking={ui.tracking}
              onTracking={(value) => dispatch({ type: "tracking", value })}
            />
          ) : (
            <BuyerTodo deps={deps} now={now} total={total} dueIn={dueIn} />
          )}
          {ui.notice ? (
            <p className="m-0 mt-2 text-[12.5px] text-red" role="alert">
              {ui.notice}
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
            them={store ? (o.buyer?.nickname ? `@${o.buyer.nickname}` : "") : (o.store?.name ?? "")}
            hasMessages={!!o.last_message}
          />
        </section>
        <div className="min-[1181px]:hidden">{side}</div>
      </div>
    </AppPage>
  );
}
