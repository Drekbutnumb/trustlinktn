import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useReducer, useState } from "react";
import { BackHandler, View } from "react-native";

import {
  Button,
  buzz,
  Card,
  EmptyState,
  goBack,
  Header,
  Screen,
  Skeleton,
  Text,
  useToast,
} from "@/components/ui";
import { ApiError, useCounters } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { orderHref, ROUTES } from "@/lib/routes";
import { getItem, setItem } from "@/lib/storage";

import {
  addToBasket,
  getBasket,
  getProduct,
  getStorePage,
  getStoreProducts,
  placeOrder,
  type Basket,
  type PlacedOrder,
  type StoreProduct,
  type StoreShop,
} from "../checkout/api";
import { checkoutReducer, checkoutView, initialForm, orderOf } from "../checkout/flow";
import type { Step } from "../checkout/rules";
import { GOV_KEY } from "../data";
import { articleCount, firstStep, modeKey, pickGroup } from "../logic";
import { nameIn, useRefs, type Names } from "../refs";
import { BasketView } from "./BasketView";
import { ConfirmStep, DataStep } from "./checkout/DataSteps";
import { DeliveryStep } from "./checkout/DeliveryStep";
import { CheckoutFooter, StepList } from "./checkout/Frame";
import { Blocked, CheckoutBelow, LeaveSheet } from "./checkout/Head";
import { AddOtherSheet, ProductStep } from "./checkout/ProductStep";
import { Done, Slip } from "./checkout/Slip";
import type { Axis, CheckoutCtx } from "./checkout/types";
import { GovSheet } from "./GovSheet";
import { SignedIn } from "./parts";

export function CheckoutScreen() {
  const { store } = useLocalSearchParams<{ store?: string }>();
  return <SignedIn>{store ? <Checkout storeId={store} /> : <BasketView />}</SignedIn>;
}

function Checkout({ storeId }: { storeId: string }) {
  const t = useTranslations("checkout");
  const tActions = useTranslations("common.actions");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const format = useFormatter();
  const toast = useToast();
  const counters = useCounters();
  const refs = useRefs();
  const [basket, setBasket] = useState<Basket | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [axes, setAxes] = useState<Record<string, Axis[]>>({});
  const [form, dispatch] = useReducer(checkoutReducer, null, () =>
    initialForm(getItem(GOV_KEY) || null),
  );
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [lineBusy, setLineBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [govOpen, setGovOpen] = useState(false);
  const [now] = useState(() => Date.now());
  const [storeTier, setStoreTier] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [others, setOthers] = useState<StoreProduct[] | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [shop, setShop] = useState<StoreShop | null>(null);
  const gov = form.governorate;
  const name = (n: Names | undefined, code: string) => nameIn(n, locale, code);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    getBasket(gov, c.signal).then(
      (b) => {
        setBasket(b);
        setLoadFailed(false);
        dispatch({ type: "loaded", step: firstStep(pickGroup(b, storeId)) });
      },
      () => {
        if (!c.signal.aborted) setLoadFailed(true);
      },
    );
    return () => c.abort();
  }, [gov, storeId, attempt]);

  const group = pickGroup(basket, storeId);
  const view = checkoutView(form, group, now);
  const { mode, fee, total, expected } = view;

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

  useFocusEffect(
    useCallback(() => {
      if (placed) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        setLeaving(true);
        return true;
      });
      return () => sub.remove();
    }, [placed]),
  );

  const totalText = total !== null ? formatDinars(total, locale) : "—";
  const dayWord = expected ? format.dateTime(expected, { weekday: "long" }) : t("dayUnknown");
  const govName = gov ? name(refs?.govs.find((g) => g.code === gov)?.name, gov) : null;
  const value = (axis: string, code: string) => name(refs?.values.get(`${axis}:${code}`), code);

  const reload = useCallback(
    () =>
      getBasket(gov).then(
        (b) => setBasket(b),
        () => undefined,
      ),
    [gov],
  );
  const fail = (e: unknown) => {
    const message =
      e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed");
    setError(message);
    toast.show(message, "error");
  };
  const editLine = async (id: string, run: () => Promise<unknown>) => {
    if (lineBusy) return;
    setLineBusy(id);
    setError(null);
    try {
      await run();
    } catch (e) {
      fail(e);
    }
    await reload();
    setLineBusy(null);
  };
  const addOther = async (productId: string) => {
    if (adding) return;
    setAdding(productId);
    setError(null);
    try {
      await addToBasket(productId);
      setAddOpen(false);
      dispatch({ type: "open", step: "product" });
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setAdding(null);
    }
  };

  const confirm = async () => {
    if (!group || !view.canConfirm || busy) return;
    setBusy(true);
    setError(null);
    try {
      setPlaced(await placeOrder(orderOf(form, group, mode)));
      buzz("success");
      counters.reload().catch(() => undefined);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const leave = () => goBack(ROUTES.market);

  if (!basket)
    return (
      <Screen>
        <Header titleSize={24} title={t("title")} backLabel={t("back")} back={leave} />
        {loadFailed ? (
          <EmptyState
            icon="alert"
            title={t("failed")}
            action={
              <Button
                style={{ alignSelf: "center" }}
                label={tActions("retry")}
                variant="outline"
                onPress={() => setAttempt((n) => n + 1)}
              />
            }
          />
        ) : (
          <View style={{ gap: 12 }}>
            <Skeleton height={60} />
            <Skeleton height={220} />
            <Skeleton height={180} />
          </View>
        )}
      </Screen>
    );

  if (!group)
    return (
      <Screen>
        <Header titleSize={24} title={t("title")} backLabel={t("back")} back={leave} />
        <Card testID="checkout-empty">
          <EmptyState
            icon="bag"
            title={t("empty.title")}
            text={t("empty.text")}
            action={
              <Button
                style={{ alignSelf: "center" }}
                label={t("backToMarket")}
                variant="outline"
                onPress={() => router.replace(ROUTES.market as Href)}
              />
            }
          />
        </Card>
      </Screen>
    );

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
  const c: CheckoutCtx = {
    group,
    basket,
    form,
    dispatch,
    view,
    dayWord,
    govName,
    name,
    value,
    summaryOf,
  };
  const stepBody = (s: Step) =>
    s === "product" ? (
      <ProductStep
        c={c}
        axes={axes}
        lineBusy={lineBusy}
        editLine={editLine}
        onAddOpen={() => setAddOpen(true)}
      />
    ) : s === "delivery" ? (
      <DeliveryStep c={c} shop={shop} onGovOpen={() => setGovOpen(true)} />
    ) : s === "data" ? (
      <DataStep c={c} />
    ) : (
      <ConfirmStep c={c} totalText={totalText} />
    );

  const footer = placed ? (
    <View style={{ gap: 8 }}>
      <Button
        testID="follow-order"
        block
        size="lg"
        label={t("done.follow")}
        iconEnd="arrowRight"
        onPress={() => router.replace(orderHref(placed.id) as Href)}
      />
      <Button
        block
        variant="outline"
        label={t("backToMarket")}
        onPress={() => router.replace(ROUTES.market as Href)}
      />
    </View>
  ) : (
    <CheckoutFooter c={c} totalText={totalText} busy={busy} onConfirm={() => void confirm()} />
  );

  return (
    <Screen footer={footer} testID="checkout">
      <Header
        titleSize={24}
        title={placed ? t("thanks") : t("title")}
        backLabel={t("back")}
        back={() => (placed ? leave() : setLeaving(true))}
        below={<CheckoutBelow group={group} tier={storeTier} placed={!!placed} />}
      />

      <Card>
        {placed ? (
          <Done store={group.store.name} dayWord={dayWord} />
        ) : view.blocked ? (
          <Blocked group={group} off={view.off} />
        ) : (
          <StepList c={c} body={stepBody} />
        )}
        {error ? (
          <Text size={13} tone="redText" accessibilityRole="alert" style={{ marginTop: 10 }}>
            {error}
          </Text>
        ) : null}
      </Card>

      <Slip
        group={group}
        placed={placed}
        recipient={form.recipient}
        address={form.address}
        city={form.city}
        govName={govName}
        mode={mode}
        fee={fee}
        totalText={totalText}
        filled={view.filled}
        arrives={expected ? t("slip.arrives", { day: dayWord }) : null}
        value={value}
        tier={storeTier}
      />

      <LeaveSheet open={leaving} onStay={() => setLeaving(false)} onLeave={leave} />
      <GovSheet
        open={govOpen}
        onClose={() => setGovOpen(false)}
        value={gov}
        onPick={(code) => {
          dispatch({ type: "governorate", code });
          setItem(GOV_KEY, code);
        }}
      />
      <AddOtherSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        storeName={group.store.name}
        inOrder={group.lines.map((l) => l.product.id)}
        others={others}
        adding={adding}
        onAdd={(id) => void addOther(id)}
      />
    </Screen>
  );
}
