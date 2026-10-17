"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { LogoMark, PriceTag, ProductPhoto } from "@/components/brand";
import { usePresence } from "@/components/motion";
import { Button, Icon, WindowBackdrop } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { ApiError, type Tier } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { groupGovernorates } from "@/lib/governorates";
import { formatDinars, totalOf } from "@/lib/money";
import { orderHref, ROUTES, storeHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import {
  addToBasket,
  getBasket,
  getCatalogueReference,
  getProduct,
  getStorePage,
  getStoreProducts,
  getStoreReference,
  patchLine,
  placeOrder,
  removeLine,
  type Basket,
  type BasketGroup,
  type PlacedOrder,
  type StoreProduct,
  type StoreShop,
} from "../api";
import { NOTE_CHOICES, NEXT_STEPS, SEES, NEVER_SEES, RULES } from "../data";
import {
  ADDRESS_MIN,
  confirmedAtOnce,
  defaultMode,
  hoursGroups,
  missingOf,
  slipFilled,
  stepReady,
  STEPS,
  WEEK,
  type CheckoutState,
  type Day,
  type Step,
} from "../rules";

type Names = { fr: string; ar: string; en: string };
type Gov = { code: string; name: Names };
type Axis = { code: string; values: { code: string; hex?: string | null; in_stock: boolean }[] };
const GOV_KEY = "tl_market_gov";

/**
 * The ordering page (docs/design/order-desktop.dc.html; build map ORD-2): a bare page in its own tab,
 * the four steps on the left, the order slip that fills itself on the right, the bar at the bottom.
 * One order = one store (`?store=<profile id>`, the basket's group). Nothing is paid here.
 */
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
  const [open, setOpen] = useState<Step | null>(null);
  // the mode the buyer picked; the store's only mode counts as picked (see `mode` below)
  const [pickedMode, setMode] = useState<string | null>(null);
  const [gov, setGov] = useState<string | null>(null);
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [recipient, setRecipient] = useState("");
  const [phone2, setPhone2] = useState("");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [commitment, setCommitment] = useState(false);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leaveAsk = usePresence(leaving);
  const [now] = useState(() => Date.now());
  // the store's level (from its products' answer), its other products, its shop for a pick-up
  const [storeTier, setStoreTier] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [others, setOthers] = useState<StoreProduct[] | null>(null);
  const [shop, setShop] = useState<StoreShop | null>(null);
  const name = (n: Names | undefined, code: string) =>
    n ? (n[locale as keyof Names] ?? n.fr) : code;

  // Lists, and the governorate chosen on the Marché.
  useEffect(() => {
    const c = new AbortController();
    Promise.all([getStoreReference(c.signal), getCatalogueReference(c.signal)]).then(
      ([stores, cat]) => {
        const values = new Map<string, Names>();
        for (const a of cat.option_axes)
          for (const v of a.values) values.set(`${a.code}:${v.code}`, v.name);
        setRefs({ govs: stores.governorates as Gov[], values });
        try {
          setGov(window.localStorage.getItem(GOV_KEY));
        } catch {
          setGov(null);
        }
      },
      () => undefined,
    );
    return () => c.abort();
  }, []);

  // The basket for the governorate (fees and modes follow it).
  useEffect(() => {
    const c = new AbortController();
    getBasket(gov, c.signal).then(
      (b) => {
        setBasket(b);
        // The page opens once on the first step not done; then only "Continuer" moves it.
        const g = b.groups.find((x) => x.store.profile_id === storeId) ?? b.groups[0];
        const ready = !!g && g.lines.every((l) => l.missing_options.length === 0 && l.in_stock);
        setOpen((o) => o ?? (ready ? "delivery" : "product"));
      },
      () => undefined,
    );
    return () => c.abort();
  }, [gov, storeId]);

  const group: BasketGroup | null = useMemo(
    () => basket?.groups.find((g) => g.store.profile_id === storeId) ?? basket?.groups[0] ?? null,
    [basket, storeId],
  );
  const modes = (group?.modes ?? []) as {
    code: string;
    fee: string | null;
    delivered: boolean;
    delay_days: number | null;
  }[];
  // A store with one way to deliver: it is chosen already, so the slip and the total (fee
  // included) match the basket from the start.
  const mode = pickedMode ?? defaultMode(modes);

  // Each product's options (to choose what is still missing, knowing the stock).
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

  // "Ajouter un autre produit de <boutique>": its products on the Marché, once asked
  const groupStore = group?.store.profile_id ?? null;
  useEffect(() => {
    if (!addOpen || !groupStore) return;
    const c = new AbortController();
    getStoreProducts(groupStore, c.signal).then(setOthers, () => setOthers([]));
    return () => c.abort();
  }, [addOpen, groupStore]);

  // the shop's address and hours, for a pick-up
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

  const chosenMode = modes.find((m) => m.code === mode) ?? null;
  const state: CheckoutState = {
    lines: (group?.lines ?? []).map((l) => ({
      optionsComplete: l.missing_options.length === 0,
      quantity: l.quantity,
      inStock: l.in_stock,
    })),
    mode,
    governorate: gov,
    city,
    address,
    recipient,
    delivered: mode === "pickup" || !!chosenMode?.delivered,
    consent,
    commitment,
  };
  const step = open ?? "product";
  const fee = mode === "pickup" ? "0" : (chosenMode?.fee ?? null);
  const total = totalOf(group?.subtotal ?? null, fee);
  const filled = slipFilled(state);
  // what the step's button still waits for, said beside it while it is disabled
  const missing = missingOf(step, state);
  const expected =
    chosenMode?.delay_days !== null && chosenMode?.delay_days !== undefined
      ? new Date(now + chosenMode.delay_days * 86_400_000)
      : null;
  const dayWord = expected ? format.dateTime(expected, { weekday: "long" }) : t("dayUnknown");

  const reload = () => getBasket(gov).then(setBasket, () => undefined);
  /** The store's products one can still add: not in this order yet, in stock, orderable. */
  const addable = (list: StoreProduct[]) => {
    const already = new Set((group?.lines ?? []).map((l) => l.product.id));
    return list.filter((p) => !already.has(p.id) && !p.sold_out && p.orderable !== false);
  };
  const fail = (e: unknown) =>
    setError(
      e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed"),
    );

  const confirm = async () => {
    if (!group || !stepReady("confirm", state) || busy) return;
    setBusy(true);
    setError(null);
    try {
      const out = await placeOrder({
        store_profile_id: group.store.profile_id,
        lines: group.lines.map((l) => ({
          product_id: l.product.id,
          options: (l.options ?? {}) as Record<string, string>,
          quantity: l.quantity,
        })),
        delivery: {
          mode: mode ?? "carrier",
          governorate: mode === "pickup" ? null : gov,
          city,
          address,
          recipient,
          phone2: phone2 || null,
          note: note || null,
        },
        consent,
        commitment,
        basket_line_ids: group.lines.map((l) => l.id),
      });
      setPlaced(out);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    try {
      window.close();
    } catch {
      /* not a tab this page opened */
    }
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
  const next = STEPS[STEPS.indexOf(step) + 1] ?? null;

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
  if (!group) return <Bare onClose={leave} step={null} t={t} />;

  const firstOrder = group.blocked === "first_order_pending";
  // a store paused or closed since the product went into the basket: nobody can order (ACC-8)
  const storeOff = group.blocked === "store_paused" || group.blocked === "store_closed";
  const blocked = firstOrder || storeOff;

  return (
    <Bare
      onClose={() => (placed ? leave() : setLeaving(true))}
      step={placed ? null : step}
      done={placed !== null}
      t={t}
      state={state}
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
            ) : storeOff ? (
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
                  const ready = stepReady(s, state);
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
                            onClick={() => setOpen(s)}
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

          {/* the order slip, filling itself */}
          <aside
            className="border-s border-dashed border-line-hi bg-panel p-5 max-[860px]:border-s-0 max-[860px]:border-t"
            aria-label={t("slip.k")}
            data-testid="order-slip"
          >
            <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-red uppercase">
              {t("slip.k")}
            </p>
            <p className="m-0 font-mono text-[14px] font-bold">
              {placed ? placed.reference : t("slip.number")}
            </p>
            <dl className="m-0 mt-4 grid grid-cols-[52px_minmax(0,1fr)] gap-x-3 gap-y-3 text-[13px]">
              <dt className="font-mono text-[11px] text-muted uppercase">{t("slip.from")}</dt>
              <dd className="m-0 flex items-center gap-1.5 font-bold">
                <StoreLink store={group.store} />
                <LevelDot tier={storeTier} />
              </dd>
              <dt className="font-mono text-[11px] text-muted uppercase">{t("slip.to")}</dt>
              <dd className="m-0">
                {recipient || address || city ? (
                  <>
                    <strong className="block">{recipient}</strong>
                    <span className="text-muted">
                      {[city, gov ? name(refs.govs.find((g) => g.code === gov)?.name, gov) : ""]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </>
                ) : (
                  <Dots />
                )}
              </dd>
              <dt className="font-mono text-[11px] text-muted uppercase">{t("slip.what")}</dt>
              <dd className="m-0">
                {group.lines.map((l) => (
                  <span key={l.id} className="flex justify-between gap-2">
                    <span>
                      {l.quantity} × {l.product.name}
                      <span className="block text-[11.5px] text-muted">
                        {Object.entries(l.options ?? {})
                          .map(([a, v]) => value(a, String(v)))
                          .join(", ")}
                      </span>
                    </span>
                    <span className="font-mono">{formatDinars(l.line_total, locale)}</span>
                  </span>
                ))}
              </dd>
              <dt className="font-mono text-[11px] text-muted uppercase">{t("slip.when")}</dt>
              <dd className="m-0">
                {mode ? (
                  <>
                    <strong className="block">
                      {expected
                        ? t("slip.arrives", { day: dayWord })
                        : t(`modes.${modeKey(mode)}.title`)}
                    </strong>
                    <span className="text-muted">
                      {t(`modes.${modeKey(mode)}.title`)}
                      {fee !== null ? ` · ${formatDinars(fee, locale)} ${t("dt")}` : ""}
                    </span>
                  </>
                ) : (
                  <Dots />
                )}
              </dd>
            </dl>
            <div className="mt-5 flex items-center gap-3 border-t border-line2 pt-3">
              <span className="min-w-0 flex-1 text-[12px] text-muted">
                <span className="block font-mono text-[11px] tracking-[0.1em] uppercase">
                  {t("slip.toCourier")}
                </span>
                {fee !== null
                  ? t("slip.split", {
                      sub: formatDinars(group.subtotal, locale),
                      fee: formatDinars(fee, locale),
                    })
                  : null}
              </span>
              <PriceTag
                amount={total !== null ? formatDinars(total, locale) : "—"}
                unit={t("dt")}
              />
            </div>
            <div className="mt-3 flex items-center gap-2 text-[11.5px] text-muted">
              <span>{t("slip.filled", { n: filled })}</span>
              <span className="flex-1" />
              <span>{t("slip.nothingNow")}</span>
            </div>
            <div className="mt-1 grid grid-cols-4 gap-1" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={cn("h-1 rounded-full", i < filled ? "bg-text" : "bg-line")}
                />
              ))}
            </div>
            <div
              className={cn(
                "mt-5 grid h-16 place-items-center rounded-md border border-dashed font-mono text-[11px] tracking-[0.12em] uppercase",
                placed ? "rotate-[-4deg] border-green text-green" : "border-line text-muted",
              )}
              data-testid="order-stamp"
            >
              {placed ? t("slip.stamp") : t("slip.stampEmpty")}
            </div>
          </aside>
        </div>
      </div>

      {/* the bottom bar */}
      {!placed ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg">
          <div className="mx-auto flex w-[min(1100px,100%)] items-center gap-3 px-4 py-3">
            <span className="size-10 overflow-hidden rounded-md">
              <ProductPhoto
                url={group.lines[0]?.product.photo?.thumb_url}
                seed={group.lines[0]?.product.id ?? "x"}
                category={group.lines[0]?.product.category_code}
                className="size-full"
              />
            </span>
            <span className="min-w-0 flex-1 text-[13px]">
              <strong className="block truncate">
                {t("bar.items", {
                  n: group.lines.reduce((s, l) => s + l.quantity, 0),
                  store: group.store.name,
                })}
              </strong>
              <span className="text-muted">{t("bar.toCourier")}</span>
            </span>
            <PriceTag amount={total !== null ? formatDinars(total, locale) : "—"} unit={t("dt")} />
            {missing && !blocked ? (
              <span
                className="max-w-[200px] text-[12px] leading-snug text-muted max-[640px]:hidden"
                data-testid="checkout-missing"
              >
                {t(`missing.${missing}`, { min: ADDRESS_MIN })}
              </span>
            ) : null}
            {step === "confirm" ? (
              <Button
                onClick={() => void confirm()}
                disabled={!stepReady("confirm", state) || busy || blocked}
                data-testid="checkout-confirm"
              >
                {t("confirm")} <Icon name="arrowRight" size={14} />
              </Button>
            ) : (
              <Button
                onClick={() => setOpen(next)}
                disabled={!stepReady(step, state) || blocked}
                data-testid="checkout-next"
              >
                {next ? t("continue", { step: t(`steps.${next}.short`) }) : t("confirm")}{" "}
                <Icon name="arrowRight" size={14} />
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {leaveAsk.mounted ? (
        <div
          {...leaveAsk.props}
          className="fixed inset-0 z-50 grid place-items-center p-4"
          role="dialog"
          aria-modal
          aria-label={t("leave.title")}
        >
          <WindowBackdrop className="bg-mask/70" />
          <div className="relative w-[min(420px,100%)] rounded-xl border border-line-hi bg-bg p-5 tl-win">
            <p className="m-0 font-display text-[18px] font-bold">{t("leave.title")}</p>
            <p className="m-0 mt-1 text-[13.5px] text-muted">{t("leave.text")}</p>
            <div className="mt-4 flex gap-2">
              <Button variant="secondary" onClick={leave}>
                {t("leave.throw")}
              </Button>
              <Button onClick={() => setLeaving(false)}>{t("leave.stay")}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </Bare>
  );

  function summaryOf(s: Step): string {
    if (s === "product") {
      const n = group!.lines.reduce((x, l) => x + l.quantity, 0);
      return t("summary.product", { n, sub: formatDinars(group!.subtotal, locale) });
    }
    if (s === "delivery")
      return [
        gov ? name(refs.govs.find((g) => g.code === gov)?.name, gov) : "",
        mode ? t(`modes.${modeKey(mode)}.title`) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    if (s === "data") return t("summary.data");
    return "";
  }

  function stepBody(s: Step) {
    if (s === "product")
      return (
        <div className="flex flex-col gap-3">
          {group!.lines.map((l) => (
            <div key={l.id} className="flex gap-3 rounded-lg border border-line bg-bg p-3">
              <span className="size-16 shrink-0 overflow-hidden rounded-md">
                <ProductPhoto
                  url={l.product.photo?.thumb_url}
                  seed={l.product.id}
                  category={l.product.category_code}
                  className="size-full"
                />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2">
                  <strong className="flex-1 text-[14px]">{l.product.name}</strong>
                  <span className="font-mono text-[13px]">
                    {formatDinars(l.line_total, locale)} {t("dt")}
                  </span>
                  <button
                    type="button"
                    aria-label={t("removeLine")}
                    className="border-0 bg-transparent text-muted"
                    onClick={async () => {
                      await removeLine(l.id).catch(fail);
                      await reload();
                    }}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
                {(axes[l.product.id] ?? []).map((axis) => (
                  <div
                    key={axis.code}
                    className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px]"
                  >
                    <span
                      className={cn(
                        "w-16",
                        l.missing_options.includes(axis.code) ? "text-warn-text" : "text-muted",
                      )}
                    >
                      {name(undefined, axis.code === "colour" ? t("colour") : t("size"))}
                    </span>
                    {axis.values.map((v) => {
                      const on =
                        (l.options as Record<string, string> | null)?.[axis.code] === v.code;
                      return (
                        <button
                          key={v.code}
                          type="button"
                          disabled={!v.in_stock}
                          aria-pressed={on}
                          title={value(axis.code, v.code)}
                          onClick={async () => {
                            await patchLine(l.id, {
                              options: {
                                ...((l.options ?? {}) as Record<string, string>),
                                [axis.code]: v.code,
                              },
                            }).catch(fail);
                            await reload();
                          }}
                          className={cn(
                            axis.code === "colour"
                              ? "size-7 rounded-full border-2 p-0"
                              : "h-7 min-w-8 rounded-sm border px-2 font-mono text-[12px]",
                            on ? "border-text" : "border-line",
                            !v.in_stock && "line-through opacity-40",
                          )}
                          style={
                            axis.code === "colour" ? { background: v.hex ?? undefined } : undefined
                          }
                        >
                          {axis.code === "colour" ? (
                            <span className="sr-only">{value(axis.code, v.code)}</span>
                          ) : (
                            value(axis.code, v.code)
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
                <div className="mt-2 flex items-center gap-2 text-[12.5px]">
                  <span className="w-16 text-muted">{t("quantity")}</span>
                  <button
                    type="button"
                    aria-label={t("less")}
                    className="size-7 rounded-sm border border-line bg-transparent text-text"
                    disabled={l.quantity <= 1}
                    onClick={async () => {
                      await patchLine(l.id, { quantity: l.quantity - 1 }).catch(fail);
                      await reload();
                    }}
                  >
                    −
                  </button>
                  <span className="w-6 text-center font-mono">{l.quantity}</span>
                  <button
                    type="button"
                    aria-label={t("more")}
                    className="size-7 rounded-sm border border-line bg-transparent text-text"
                    onClick={async () => {
                      await patchLine(l.id, { quantity: l.quantity + 1 }).catch(fail);
                      await reload();
                    }}
                  >
                    +
                  </button>
                  {!l.in_stock ? <span className="text-red">{t("outOfStock")}</span> : null}
                </div>
              </div>
            </div>
          ))}
          <div>
            <button
              type="button"
              aria-expanded={addOpen}
              onClick={() => setAddOpen(!addOpen)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-dashed border-line-hi bg-transparent px-3 text-[13px] font-bold text-text"
              data-testid="checkout-add-other"
            >
              <Icon name="plus" size={14} strokeWidth={2.4} />
              {t("addOther", { store: group!.store.name })}
            </button>
            {addOpen ? (
              <div
                className="mt-2 flex flex-col rounded-lg border border-line bg-bg p-1.5"
                data-testid="checkout-others"
              >
                {others === null ? null : addable(others).length === 0 ? (
                  <p className="m-0 px-2 py-1.5 text-[12.5px] text-muted">
                    {t("addNone", { store: group!.store.name })}
                  </p>
                ) : (
                  addable(others).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="flex w-full items-center gap-2.5 rounded-md border-0 bg-transparent px-2 py-1.5 text-start text-text hover:bg-panel2"
                      onClick={async () => {
                        setError(null);
                        try {
                          await addToBasket(p.id);
                          setAddOpen(false);
                          // its options are chosen here: the page stays on "Le produit"
                          setOpen("product");
                          await reload();
                        } catch (e) {
                          fail(e);
                        }
                      }}
                    >
                      <span className="size-9 shrink-0 overflow-hidden rounded-md">
                        <ProductPhoto
                          url={p.photos[0]?.thumb_url ?? p.photos[0]?.url}
                          seed={p.id}
                          category={p.category_code}
                          className="size-full"
                        />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold">
                        {p.name}
                      </span>
                      <span className="font-mono text-[13px] font-bold">
                        {formatDinars(p.promo_price ?? p.price, locale)} {t("dt")}
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>
          <p className="m-0 text-[12px] text-muted">{t("oneStore")}</p>
        </div>
      );
    if (s === "delivery")
      return (
        <div className="flex flex-col gap-3">
          <span className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            {t("how")}
          </span>
          <div
            className="grid grid-cols-3 gap-2 max-[640px]:grid-cols-1"
            role="radiogroup"
            aria-label={t("how")}
          >
            {modes.map((m) => (
              <button
                key={m.code}
                type="button"
                role="radio"
                aria-checked={mode === m.code}
                disabled={!!gov && !m.delivered && m.code !== "pickup"}
                onClick={() => setMode(m.code)}
                className={cn(
                  "rounded-lg border p-3 text-start text-[12.5px] text-text disabled:opacity-50",
                  mode === m.code ? "border-text bg-panel2" : "border-line bg-transparent",
                )}
              >
                <strong className="block text-[13.5px]">
                  {t(`modes.${modeKey(m.code)}.title`)}
                </strong>
                <span className="text-muted">
                  {!gov || m.delivered || m.code === "pickup"
                    ? t(`modes.${modeKey(m.code)}.text`)
                    : t("notDelivered")}
                </span>
                {m.fee !== null ? (
                  <strong className="mt-1 block font-mono">
                    {formatDinars(m.fee, locale)} {t("dt")}
                  </strong>
                ) : null}
              </button>
            ))}
          </div>
          {mode !== "pickup" ? (
            <>
              <span className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                {t("where")}
              </span>
              <div className="grid grid-cols-2 gap-2 max-[640px]:grid-cols-1">
                <select
                  value={gov ?? ""}
                  onChange={(e) => {
                    setGov(e.target.value || null);
                    try {
                      window.localStorage.setItem(GOV_KEY, e.target.value);
                    } catch {
                      /* storage blocked */
                    }
                  }}
                  aria-label={t("governorate")}
                  className={INPUT}
                  data-testid="checkout-governorate"
                >
                  <option value="">{t("governorate")}</option>
                  {groupGovernorates(refs.govs).map((g) => (
                    <optgroup key={g.key} label={t(`regions.${g.key}`)}>
                      {g.rows.map((r) => (
                        <option key={r.code} value={r.code}>
                          {name(r.name, r.code)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={t("city")}
                  aria-label={t("city")}
                  className={INPUT}
                  data-testid="checkout-city"
                />
              </div>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t("address")}
                aria-label={t("address")}
                className={INPUT}
                data-testid="checkout-address"
              />
            </>
          ) : (
            <div
              className="flex gap-2.5 rounded-lg border border-line bg-bg p-3 text-[13.5px] leading-[1.5]"
              data-testid="checkout-pickup"
            >
              <Icon name="mapPin" size={16} className="mt-0.5 shrink-0 text-muted" />
              <span className="min-w-0">
                <strong className="block">
                  {shop?.address
                    ? t("pickup.at", {
                        address: [
                          shop.address,
                          shop.governorate
                            ? name(shop.governorate.name, shop.governorate.code)
                            : "",
                        ]
                          .filter(Boolean)
                          .join(", "),
                      })
                    : t("pickup.atShop", { store: group!.store.name })}
                </strong>
                <ShopHours hours={shop?.hours ?? null} />
                <span className="block">{t("pickup.ready")}</span>
                {shop?.maps_url ? (
                  <a
                    href={shop.maps_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-text"
                  >
                    {t("pickup.map")}
                  </a>
                ) : null}
              </span>
            </div>
          )}
          <span className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            {t("forWhom")}
          </span>
          <div className="grid grid-cols-2 gap-2 max-[640px]:grid-cols-1">
            <input
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder={mode === "pickup" ? t("pickup.recipient") : t("recipient")}
              aria-label={mode === "pickup" ? t("pickup.recipient") : t("recipient")}
              className={INPUT}
              data-testid="checkout-recipient"
            />
            <input
              value={phone2}
              onChange={(e) => setPhone2(e.target.value)}
              placeholder={t("phone2")}
              aria-label={t("phone2")}
              className={INPUT}
              inputMode="tel"
            />
          </div>
          {basket?.phone_masked ? (
            <p className="m-0 flex items-center gap-1.5 text-[12.5px] text-text-soft">
              <Icon name="check" size={12} className="text-green" />{" "}
              {t("phoneGoes", { phone: basket.phone_masked })}
            </p>
          ) : null}
          <span className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            {t("noteK")}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {NOTE_CHOICES.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={note === t(`notes.${k}`)}
                onClick={() => setNote(t(`notes.${k}`))}
                className={cn(
                  "h-8 rounded-full border px-3 text-[12.5px] font-bold",
                  note === t(`notes.${k}`)
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-text",
                )}
              >
                {t(`notes.${k}`)}
              </button>
            ))}
          </div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 160))}
            placeholder={t("notePh")}
            aria-label={t("noteK")}
            className={INPUT}
          />
        </div>
      );
    if (s === "data")
      return (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3 max-[640px]:grid-cols-1">
            <div className="rounded-lg border border-line p-3">
              <p className="m-0 mb-2 font-mono text-[11px] tracking-[0.12em] text-green uppercase">
                {t("sees.k")}
              </p>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[12.5px]">
                {SEES.map((k) => (
                  <li key={k} className="flex gap-1.5">
                    <Icon name="check" size={12} className="mt-0.5 text-green" />
                    <span>
                      <strong>{t(`sees.${k}.b`)}</strong>{" "}
                      <span className="text-muted">{t(`sees.${k}.text`)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-line p-3">
              <p className="m-0 mb-2 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                {t("never.k")}
              </p>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[12.5px] text-muted">
                {NEVER_SEES.map((k) => (
                  <li key={k} className="flex gap-1.5">
                    <Icon name="close" size={12} className="mt-0.5" />
                    {t(`never.${k}`)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="m-0 text-[12.5px] text-muted">{t("dataNote")}</p>
          <label className="flex items-center gap-2 rounded-lg border border-line p-3 text-[13.5px] font-bold">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              data-testid="checkout-consent"
            />
            {t("consent", { store: group!.store.name })}
          </label>
        </div>
      );
    return (
      <div className="flex flex-col gap-3">
        <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-y-1.5 rounded-lg border border-line p-3 text-[13px]">
          <dt className="text-muted">{t("recap.products")}</dt>
          <dd className="m-0 text-end font-bold">{summaryOf("product")}</dd>
          <dt className="text-muted">{t("recap.delivery")}</dt>
          <dd className="m-0 text-end font-bold">
            {mode ? t(`modes.${modeKey(mode)}.title`) : "—"}
            {fee !== null ? ` · ${formatDinars(fee, locale)} ${t("dt")}` : ""}
          </dd>
          <dt className="text-muted">{t("recap.arrives")}</dt>
          <dd className="m-0 text-end font-bold">{dayWord}</dd>
          <dt className="text-muted">{t("recap.at")}</dt>
          <dd className="m-0 text-end font-bold">
            {[recipient, city].filter(Boolean).join(" · ")}
          </dd>
          <dt className="pt-2 font-bold">{t("recap.toCourier")}</dt>
          <dd className="m-0 pt-2 text-end">
            <PriceTag
              amount={total !== null ? formatDinars(total, locale) : "—"}
              unit={t("dt")}
              size="sm"
            />
          </dd>
        </dl>
        <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 text-[12px] max-[640px]:grid-cols-1">
          {RULES.map((k) => (
            <li key={k}>
              <strong className="block">{t(`rules.${k}.b`, { store: group!.store.name })}</strong>
              <span className="text-muted">
                {t(`rules.${k}.text`, { store: group!.store.name })}
              </span>
            </li>
          ))}
        </ul>
        <div className="rounded-lg border border-warn-text/50 p-3 text-[12.5px]">
          <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-warn-text uppercase">
            {t("missed.k")}
          </p>
          <p className="m-0 mt-1 font-display text-[16px] font-bold">{t("missed.title")}</p>
          <ol className="m-0 mt-2 flex flex-col gap-1 ps-5">
            <li>
              <strong>{t("missed.call.b")}</strong>{" "}
              <span className="text-muted">{t("missed.call.text")}</span>
            </li>
            <li>
              <strong>{t("missed.nobody.b")}</strong>{" "}
              <span className="text-muted">{t("missed.nobody.text")}</span>
            </li>
          </ol>
          <p className="m-0 mt-2 text-muted">{t("missed.free")}</p>
          <label className="mt-3 flex items-center gap-2 font-bold">
            <input
              type="checkbox"
              checked={commitment}
              onChange={(e) => setCommitment(e.target.checked)}
              data-testid="checkout-commitment"
            />
            {t("commitment", { day: dayWord, phone: basket?.phone_masked ?? "" })}
          </label>
        </div>
      </div>
    );
  }
}

const INPUT = "h-10 w-full rounded-md border border-line bg-input px-3 text-[14px] text-text";

/** The store's name, a link to its page in a new tab (this page is the order being written). */
function StoreLink({ store }: { store: { name: string; slug?: string | null } }) {
  const t = useTranslations("checkout");
  if (!store.slug) return <span>{store.name}</span>;
  return (
    <Link
      href={storeHref(store.slug)}
      target="_blank"
      rel="noopener noreferrer"
      title={t("storePage")}
      className="text-inherit underline decoration-line-hi underline-offset-[3px]"
    >
      {store.name}
    </Link>
  );
}

/** The store's level as a dot in its tier colour (the evidence state, never a verdict). */
function LevelDot({ tier }: { tier: string | null }) {
  const tiers = useTranslations("tiers");
  if (!tier || !(tier in TIER_LOOK)) return null;
  const label = tiers(`${tier as Tier}.label`);
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-block size-[7px] shrink-0 rounded-full"
      style={{ background: `var(${TIER_LOOK[tier as Tier].color})` }}
    />
  );
}

/** "Lun.–sam. 10:00–18:00 · sur rendez-vous": the shop's week, its days in the reader's language. */
function ShopHours({ hours }: { hours: StoreShop["hours"] }) {
  const t = useTranslations("checkout.pickup");
  const format = useFormatter();
  // 5 January 2026 is a Monday: the week's days in order, named by the reader's locale
  const dayName = (d: Day) =>
    format.dateTime(new Date(2026, 0, 5 + WEEK.indexOf(d)), { weekday: "short" });
  const groups = hoursGroups((hours?.days ?? {}) as Partial<Record<Day, string[][]>>);
  const parts = groups.map(
    (g) =>
      `${g.from === g.to ? dayName(g.from) : `${dayName(g.from)}–${dayName(g.to)}`} ${g.ranges.join(", ")}`,
  );
  if (hours?.appointment) parts.push(t("appointment"));
  if (parts.length === 0) return null;
  return <span className="block text-muted">{t("hours", { hours: parts.join(" · ") })}</span>;
}

/** Modes the words know; another code reads as the carrier (the store's own mode list is data). */
function modeKey(code: string): "carrier" | "own" | "pickup" {
  return code === "pickup" ? "pickup" : code === "own" ? "own" : "carrier";
}

function Dots() {
  return (
    <span
      className="block h-3 w-28 rounded-full border-b border-dotted border-line-hi"
      aria-hidden
    />
  );
}

/** The bare frame: a thin bar on top (logo, back, the four steps, "on paie à la livraison"). */
function Bare({
  children,
  onClose,
  step,
  done = false,
  state,
  t,
}: {
  children?: React.ReactNode;
  onClose: () => void;
  step: Step | null;
  done?: boolean;
  state?: CheckoutState;
  t: ReturnType<typeof useTranslations<"checkout">>;
}) {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-[min(1100px,100%)] items-center gap-4 px-4">
          <LogoMark />
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 border-0 bg-transparent text-[13px] font-bold text-text"
          >
            <Icon name="arrowLeft" size={14} /> {t("back")}
          </button>
          <ol
            className="m-0 flex flex-1 list-none items-center justify-center gap-3 p-0 max-[860px]:hidden"
            aria-label={t("stepsAria")}
          >
            {STEPS.map((s, i) => {
              const ready = done || (state ? stepReady(s, state) : false);
              return (
                <li
                  key={s}
                  className={cn(
                    "inline-flex items-center gap-1.5 text-[12.5px] font-bold",
                    s === step ? "text-text" : ready ? "text-text-soft" : "text-muted",
                  )}
                  aria-current={s === step ? "step" : undefined}
                >
                  <span
                    className={cn(
                      "grid size-5 place-items-center rounded-full border text-[10.5px]",
                      ready
                        ? "border-text bg-text text-bg"
                        : s === step
                          ? "border-red text-red"
                          : "border-line-hi",
                    )}
                  >
                    {ready ? <Icon name="check" size={10} strokeWidth={3} /> : i + 1}
                  </span>
                  {t(`steps.${s}.short`)}
                </li>
              );
            })}
          </ol>
          <span className="rounded-full border border-line px-3 py-1 text-[11.5px] font-bold text-text-soft max-[640px]:hidden">
            {t("payAtDelivery")}
          </span>
        </div>
      </header>
      {children}
    </div>
  );
}

function Done({
  store,
  placed,
  dayWord,
  t,
}: {
  store: string;
  placed: PlacedOrder;
  dayWord: string;
  t: ReturnType<typeof useTranslations<"checkout">>;
}) {
  // The store confirms by itself what is in stock: then the order is confirmed already and the
  // first step is done, not a 24-hour wait.
  const confirmed = confirmedAtOnce(placed.status);
  const current = confirmed ? 1 : 0;
  return (
    <div data-testid="checkout-done" data-confirmed={confirmed ? "" : undefined}>
      <p className="m-0 font-mono text-[11px] tracking-[0.12em] text-green uppercase">
        {t("done.k")}
      </p>
      <h2 className="m-0 mt-1 font-display text-[22px]">
        {t(confirmed ? "done.titleConfirmed" : "done.title", { store })}
      </h2>
      <p className="m-0 mt-1 text-[13.5px] text-muted">
        {t(confirmed ? "done.textConfirmed" : "done.text", { store })}
      </p>
      <ol className="m-0 mt-4 flex flex-col gap-2 p-0 ps-0">
        {NEXT_STEPS.map((k, i) => (
          <li key={k} className="flex gap-2 text-[13px]">
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full border text-[11px]",
                i < current
                  ? "border-text bg-text text-bg"
                  : i === current
                    ? "border-red text-red"
                    : "border-line-hi",
              )}
            >
              {i < current ? <Icon name="check" size={12} strokeWidth={3} /> : i + 1}
            </span>
            <span>
              <strong className="block">{t(`done.next.${k}.b`, { store })}</strong>
              <span className="text-muted">
                {i < current
                  ? t("done.next.confirms.textDone")
                  : t(`done.next.${k}.text`, { day: dayWord })}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className="m-0 mt-4 rounded-md border border-warn-text/50 bg-warn-bg px-3 py-2 text-[12.5px]">
        {t("done.phone", { day: dayWord, store })}
      </p>
      <div className="mt-4 flex gap-2">
        <Link
          href={orderHref(placed.id)}
          className="inline-flex h-10 items-center rounded-md bg-red px-4 font-bold text-on-red no-underline"
          data-testid="follow-order"
        >
          {t("done.follow")}
        </Link>
        <Link
          href={ROUTES.market}
          className="inline-flex h-10 items-center rounded-md border border-line px-4 font-bold text-text no-underline"
        >
          {t("backToMarket")}
        </Link>
      </div>
    </div>
  );
}
