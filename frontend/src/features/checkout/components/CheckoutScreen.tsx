"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useReducer, useState } from "react";

import { Icon } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { isTransient, LoadFailure } from "@/lib/load";
import { formatDinars } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  getBasket,
  getCatalogueReference,
  getProduct,
  getStorePage,
  getStoreProducts,
  getStoreReference,
  placeOrder,
  type Basket,
  type BasketGroup,
  type PlacedOrder,
  type StoreProduct,
  type StoreShop,
} from "../api";
import {
  articleCount,
  checkoutReducer,
  checkoutView,
  firstStep,
  initialForm,
  modeKey,
  orderOf,
  pickGroup,
} from "../flow";
import { STEPS, stepReady, type Step } from "../rules";
import { Bar, LeaveDialog } from "./Bar";
import { ConfirmStep, DataStep } from "./DataSteps";
import { DeliveryStep } from "./DeliveryStep";
import { Bare, Done, LevelDot, StoreLink } from "./frame";
import { ProductStep } from "./ProductStep";
import { Slip } from "./Slip";
import { GOV_KEY, type Axis, type CheckoutCtx, type Gov, type Names } from "./types";

export function CheckoutScreen() {
  return (
    <RequireAuth fallback={<div className="min-h-dvh" />}>
      <Checkout />
    </RequireAuth>
  );
}

function Checkout() {
  const t = useTranslations("checkout");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const params = useSearchParams();
  const storeId = params.get("store");
  const [basket, setBasket] = useState<Basket | null>(null);
  const [axes, setAxes] = useState<Record<string, Axis[]>>({});
  const [refs, setRefs] = useState<{ govs: Gov[]; values: Map<string, Names> }>({
    govs: [],
    values: new Map(),
  });
  const [form, dispatch] = useReducer(checkoutReducer, null, () => initialForm());
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [round, setRound] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [now] = useState(() => Date.now());
  const [storeTier, setStoreTier] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [others, setOthers] = useState<StoreProduct[] | null>(null);
  const [shop, setShop] = useState<StoreShop | null>(null);
  const gov = form.governorate;
  const name = (n: Names | undefined, code: string) =>
    n ? (n[locale as keyof Names] ?? n.fr) : code;

  useEffect(() => {
    const c = new AbortController();
    Promise.all([getStoreReference(c.signal), getCatalogueReference(c.signal)]).then(
      ([stores, cat]) => {
        const values = new Map<string, Names>();
        for (const a of cat.option_axes)
          for (const v of a.values) values.set(`${a.code}:${v.code}`, v.name);
        setRefs({ govs: stores.governorates as Gov[], values });
        let saved: string | null = null;
        try {
          saved = window.localStorage.getItem(GOV_KEY);
        } catch {
          saved = null;
        }
        dispatch({ type: "governorate", code: saved });
      },
      () => undefined,
    );
    return () => c.abort();
  }, []);

  useEffect(() => {
    const c = new AbortController();
    getBasket(gov, c.signal).then(
      (b) => {
        setBasket(b);
        dispatch({ type: "loaded", step: firstStep(pickGroup(b, storeId)) });
        setFailure(null);
      },
      (e: unknown) => {
        if (!c.signal.aborted && isTransient(e)) setFailure(e);
      },
    );
    return () => c.abort();
  }, [gov, storeId, round]);

  const group: BasketGroup | null = useMemo(() => pickGroup(basket, storeId), [basket, storeId]);
  const view = checkoutView(form, group, now);
  const { mode, step, expected, blocked } = view;

  const productIds = (group?.lines ?? []).map((l) => l.product.id).join(",");
  useEffect(() => {
    if (!productIds) return;
    const c = new AbortController();
    Promise.all(
      productIds.split(",").map((id) =>
        getProduct(id, c.signal).then(
          (p) => {
            setStoreTier(p.store.tier);
            return [id, p.axes as Axis[]] as const;
          },
          () => [id, [] as Axis[]] as const,
        ),
      ),
    ).then(
      (pairs) => setAxes(Object.fromEntries(pairs)),
      () => undefined,
    );
    return () => c.abort();
  }, [productIds]);

  const groupStore = group?.store.profile_id ?? null;
  useEffect(() => {
    if (!addOpen || !groupStore) return;
    const c = new AbortController();
    getStoreProducts(groupStore, c.signal).then(setOthers, () => setOthers([]));
    return () => c.abort();
  }, [addOpen, groupStore]);

  const storeSlug = group?.store.slug ?? null;
  useEffect(() => {
    if (mode !== "pickup" || !storeSlug) return;
    const c = new AbortController();
    getStorePage(storeSlug, c.signal).then(
      (s) => setShop(s.shop ?? null),
      () => setShop(null),
    );
    return () => c.abort();
  }, [mode, storeSlug]);

  const dayWord = expected ? format.dateTime(expected, { weekday: "long" }) : t("dayUnknown");
  const govName = gov ? name(refs.govs.find((g) => g.code === gov)?.name, gov) : null;

  const reload = () => getBasket(gov).then(setBasket, () => undefined);
  const fail = (e: unknown) =>
    setError(
      e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed"),
    );

  const confirm = async () => {
    if (!group || !view.canConfirm || busy) return;
    setBusy(true);
    setError(null);
    try {
      setPlaced(await placeOrder(orderOf(form, group, mode)));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    try {
      window.close();
    } catch {}
    router.push(ROUTES.market);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !placed) setLeaving(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [placed]);

  const value = (axis: string, code: string) => name(refs.values.get(`${axis}:${code}`), code);

  if (basket && !group) {
    return (
      <Bare onClose={() => setLeaving(true)} step={null} t={t}>
        <div
          className="mx-auto mt-16 max-w-lg rounded-xl border border-line bg-panel p-6 text-center"
          data-testid="checkout-empty"
        >
          <p className="m-0 font-bold">{t("empty.title")}</p>
          <p className="m-0 mt-1 text-[13.5px] text-muted">{t("empty.text")}</p>
          <Link href={ROUTES.market} className="mt-3 inline-block font-bold text-text">
            {t("backToMarket")}
          </Link>
        </div>
      </Bare>
    );
  }
  if (!basket && failure)
    return (
      <Bare onClose={leave} step={null} t={t}>
        <LoadFailure
          className="mx-auto mt-16 max-w-lg"
          error={failure}
          onRetry={() => {
            setFailure(null);
            setRound((n) => n + 1);
          }}
        />
      </Bare>
    );
  if (!group) return <Bare onClose={leave} step={null} t={t} />;

  const summaryOf = (s: Step): string => {
    if (s === "product")
      return t("summary.product", {
        n: articleCount(group),
        sub: formatDinars(group.subtotal, locale),
      });
    if (s === "delivery")
      return [govName ?? "", mode ? t(`modes.${modeKey(mode)}.title`) : ""]
        .filter(Boolean)
        .join(" · ");
    if (s === "data") return t("summary.data");
    return "";
  };
  const c: CheckoutCtx = { group, basket, form, dispatch, view, dayWord, name, value, summaryOf };
  const stepBody = (s: Step) =>
    s === "product" ? (
      <ProductStep
        c={c}
        axes={axes}
        addOpen={addOpen}
        onAddOpen={setAddOpen}
        others={others}
        fail={fail}
        clearError={() => setError(null)}
        reload={reload}
      />
    ) : s === "delivery" ? (
      <DeliveryStep c={c} govs={refs.govs} shop={shop} />
    ) : s === "data" ? (
      <DataStep c={c} />
    ) : (
      <ConfirmStep c={c} />
    );

  return (
    <Bare
      onClose={() => (placed ? leave() : setLeaving(true))}
      step={placed ? null : step}
      done={placed !== null}
      t={t}
      state={view.state}
    >
      <div className="mx-auto w-[min(1100px,100%)] px-4 pt-6 pb-32" data-testid="checkout">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="m-0 font-display text-[28px]">{placed ? t("thanks") : t("title")}</h1>
            <p className="m-0 mt-1 text-[13.5px] text-muted">
              {placed ? t("thanksSub") : t("sub")}
            </p>
          </div>
          <span
            className="inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1.5 text-[12.5px] font-bold"
            data-testid="checkout-store"
          >
            <StoreLink store={group.store} />
            <LevelDot tier={storeTier} />
          </span>
        </div>

        <div className="mt-4 grid grid-cols-[minmax(0,1fr)_340px] overflow-hidden rounded-xl border border-line bg-bg shadow-lg max-[860px]:grid-cols-1">
          <div className="bg-panel p-5">
            {placed ? (
              <Done store={group.store.name} placed={placed} dayWord={dayWord} t={t} />
            ) : view.off ? (
              <div
                className="rounded-lg border border-warn-text/50 bg-warn-bg p-4"
                data-testid="checkout-store-off"
              >
                <p className="m-0 font-bold text-warn-text">
                  {errors(group.blocked as "store_paused" | "store_closed")}
                </p>
              </div>
            ) : blocked ? (
              <div
                className="rounded-lg border border-warn-text/50 bg-warn-bg p-4"
                data-testid="checkout-blocked"
              >
                <p className="m-0 font-bold text-warn-text">{t("firstOrder.title")}</p>
                <p className="m-0 mt-1 text-[13.5px]">{t("firstOrder.text")}</p>
                <Link href={ROUTES.orders} className="mt-2 inline-block font-bold text-text">
                  {t("firstOrder.link")}
                </Link>
              </div>
            ) : (
              <ol className="m-0 flex list-none flex-col gap-3 p-0">
                {STEPS.map((s, i) => {
                  const ready = stepReady(s, view.state);
                  const isOpen = s === step;
                  return (
                    <li
                      key={s}
                      className={cn("rounded-lg", isOpen && "border border-line bg-panel2/40 p-3")}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            "grid size-7 place-items-center rounded-full border text-[12px] font-bold",
                            ready && !isOpen
                              ? "border-text bg-text text-bg"
                              : isOpen
                                ? "border-red text-red"
                                : "border-line-hi text-muted",
                          )}
                        >
                          {ready && !isOpen ? (
                            <Icon name="check" size={13} strokeWidth={3} />
                          ) : (
                            i + 1
                          )}
                        </span>
                        <strong className={cn("text-[15px]", !isOpen && !ready && "text-muted")}>
                          {t(`steps.${s}.title`)}
                        </strong>
                        {ready && !isOpen ? (
                          <span className="truncate text-[12.5px] text-muted">{summaryOf(s)}</span>
                        ) : null}
                        <span className="flex-1" />
                        {ready && !isOpen ? (
                          <button
                            type="button"
                            className="border-0 bg-transparent text-[12.5px] font-bold text-text"
                            onClick={() => dispatch({ type: "open", step: s })}
                          >
                            {t("edit")}
                          </button>
                        ) : null}
                      </div>
                      {isOpen ? <div className="mt-3">{stepBody(s)}</div> : null}
                    </li>
                  );
                })}
              </ol>
            )}
            {error ? (
              <p className="m-0 mt-3 text-[13px] text-red" role="alert">
                {error}
              </p>
            ) : null}
          </div>

          <Slip c={c} placed={placed} govName={govName} storeTier={storeTier} />
        </div>
      </div>

      {!placed ? <Bar c={c} busy={busy} onConfirm={() => void confirm()} /> : null}
      <LeaveDialog open={leaving} onLeave={leave} onStay={() => setLeaving(false)} />
    </Bare>
  );
}
