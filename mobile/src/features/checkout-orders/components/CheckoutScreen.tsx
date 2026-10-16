import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Animated, BackHandler, Linking, Pressable, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import {
  Button,
  buzz,
  Card,
  Chip,
  EmptyState,
  goBack,
  Header,
  Icon,
  Input,
  Kicker,
  Pill,
  Screen,
  Sheet,
  Skeleton,
  Text,
  useToast,
} from "@/components/ui";
import { ApiError, useCounters } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars, totalOf } from "@/lib/money";
import { orderHref, ROUTES } from "@/lib/routes";
import { getItem, setItem } from "@/lib/storage";
import { useTheme } from "@/theme";

import {
  addToBasket,
  getBasket,
  getProduct,
  getStorePage,
  getStoreProducts,
  patchLine,
  placeOrder,
  removeLine,
  type Basket,
  type BasketGroup,
  type PlacedOrder,
  type StoreProduct,
  type StoreShop,
} from "../checkout/api";
import { NEVER_SEES, NEXT_STEPS, NOTE_CHOICES, RULES, SEES } from "../checkout/data";
import { slipFilled, stepReady, STEPS, type CheckoutState, type Step } from "../checkout/rules";
import { GOV_KEY, NOTE_MAX } from "../data";
import {
  addableProducts,
  articleCount,
  expectedDay,
  firstStep,
  modeKey,
  nextStepOf,
  pickGroup,
  storeOff,
} from "../logic";
import { nameIn, useRefs, type Names } from "../refs";
import { BasketView } from "./BasketView";
import { ShopHours, StoreLine } from "./extras";
import { GovSheet } from "./GovSheet";
import { CheckRow, SelectField, SignedIn } from "./parts";

type Axis = { code: string; values: { code: string; hex?: string | null; in_stock: boolean }[] };
type Mode = {
  code: string;
  fee: string | null;
  delivered: boolean | null;
  delay_days: number | null;
};

/**
 * The ordering page (docs/design/order-desktop.dc.html; build map ORD-2), on the phone: `/checkout`
 * alone is the basket per store; `/checkout?store=<profile id>` is the four steps of that store's
 * order, the order slip that fills itself under them, the total and the next step in the footer.
 * One order = one store. Nothing is paid here.
 */
export function CheckoutScreen() {
  const { store } = useLocalSearchParams<{ store?: string }>();
  return <SignedIn>{store ? <Checkout storeId={store} /> : <BasketView />}</SignedIn>;
}

function Checkout({ storeId }: { storeId: string }) {
  const t = useTranslations("checkout");
  const tApp = useTranslations("app.checkoutOrders");
  const tActions = useTranslations("common.actions");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const counters = useCounters();
  const refs = useRefs();
  const [basket, setBasket] = useState<Basket | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [axes, setAxes] = useState<Record<string, Axis[]>>({});
  const [open, setOpen] = useState<Step | null>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [gov, setGov] = useState<string | null>(() => getItem(GOV_KEY) || null);
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [recipient, setRecipient] = useState("");
  const [phone2, setPhone2] = useState("");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [commitment, setCommitment] = useState(false);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [lineBusy, setLineBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [govOpen, setGovOpen] = useState(false);
  const [now] = useState(() => Date.now());
  // the store's level (from its products' answer), its other products, its shop for a pick-up
  const [storeTier, setStoreTier] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [others, setOthers] = useState<StoreProduct[] | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [shop, setShop] = useState<StoreShop | null>(null);
  const name = (n: Names | undefined, code: string) => nameIn(n, locale, code);

  // The basket for the governorate (fees and modes follow it); the page opens once on the first
  // step not done, then only "Continuer" (or "Modifier") moves it.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    getBasket(gov, c.signal).then(
      (b) => {
        setBasket(b);
        setLoadFailed(false);
        setOpen((o) => o ?? firstStep(pickGroup(b, storeId)));
      },
      () => {
        if (!c.signal.aborted) setLoadFailed(true);
      },
    );
    return () => c.abort();
  }, [gov, storeId, attempt]);

  const group: BasketGroup | null = pickGroup(basket, storeId);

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

  // Android's back button asks before throwing the order slip away (the website's Escape); only
  // while this page is on screen (the store's page opened over it goes back as usual).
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

  const modes = (group?.modes ?? []) as Mode[];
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
  const totalText = total !== null ? formatDinars(total, locale) : "—";
  const filled = slipFilled(state);
  const expected = expectedDay(now, chosenMode?.delay_days);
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
  // "Ajouter un autre produit": added to the basket in place; its options are chosen here, on
  // "Le produit" (the page goes back to that step)
  const addOther = async (productId: string) => {
    if (adding) return;
    setAdding(productId);
    setError(null);
    try {
      await addToBasket(productId);
      setAddOpen(false);
      setOpen("product");
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setAdding(null);
    }
  };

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
      buzz("success");
      counters.reload().catch(() => undefined);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const leave = () => goBack(ROUTES.market);
  const next = nextStepOf(step);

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

  const firstOrder = group.blocked === "first_order_pending";
  const off = storeOff(group);
  const blocked = firstOrder || off;
  const first = group.lines[0];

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
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {first ? (
          <ProductPhoto
            url={first.product.photo?.thumb_url}
            seed={first.product.id}
            category={first.product.category_code}
            size={40}
          />
        ) : null}
        <View style={{ flex: 1 }}>
          <Text weight={700} size={13.5} numberOfLines={1}>
            {t("bar.items", { n: articleCount(group), store: group.store.name })}
          </Text>
          <Text size={12} tone="muted" numberOfLines={1}>
            {t("bar.toCourier")} · {t("slip.filled", { n: filled })}
          </Text>
        </View>
        <PriceTag amount={totalText} unit={t("dt")} />
      </View>
      {step === "confirm" ? (
        <Button
          testID="checkout-confirm"
          block
          size="lg"
          label={t("confirm")}
          iconEnd="arrowRight"
          loading={busy}
          disabled={!stepReady("confirm", state) || busy || blocked}
          onPress={() => void confirm()}
        />
      ) : (
        <Button
          testID="checkout-next"
          block
          size="lg"
          label={next ? t("continue", { step: t(`steps.${next}.short`) }) : t("confirm")}
          iconEnd="arrowRight"
          disabled={!stepReady(step, state) || blocked}
          onPress={() => setOpen(next)}
        />
      )}
    </View>
  );

  return (
    <Screen footer={footer} testID="checkout">
      <Header
        titleSize={24}
        title={placed ? t("thanks") : t("title")}
        backLabel={t("back")}
        back={() => (placed ? leave() : setLeaving(true))}
        below={
          <View style={{ gap: 8 }}>
            <Text size={13.5} tone="muted">
              {placed ? t("thanksSub") : tApp("sub")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
              <View
                testID="checkout-store"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  maxWidth: "100%",
                  borderWidth: 1,
                  borderColor: theme.colors.lineHi,
                  backgroundColor: theme.colors.panel2,
                  borderRadius: theme.radii.sm,
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                }}
              >
                <Icon name="store" size={13} tone="text" />
                <StoreLine store={group.store} tier={storeTier} size={12.5} />
              </View>
              <Chip label={t("payAtDelivery")} icon="deal" />
            </View>
          </View>
        }
      />

      <Card>
        {placed ? (
          <Done store={group.store.name} dayWord={dayWord} />
        ) : off ? (
          <View testID="checkout-store-off" style={warnBox(theme)}>
            <Text weight={700} tone="warnText">
              {errors(group.blocked as "store_paused")}
            </Text>
          </View>
        ) : blocked ? (
          <View testID="checkout-blocked" style={[warnBox(theme), { gap: 6 }]}>
            <Text weight={700} tone="warnText">
              {t("firstOrder.title")}
            </Text>
            <Text size={13.5}>{t("firstOrder.text")}</Text>
            <Button
              variant="ghost"
              size="sm"
              label={t("firstOrder.link")}
              iconEnd="chevronRight"
              onPress={() => router.push(ROUTES.orders as Href)}
              style={{ paddingHorizontal: 0 }}
            />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {STEPS.map((s, i) => {
              const ready = stepReady(s, state);
              const isOpen = s === step;
              return (
                <View
                  key={s}
                  testID={`step-${s}`}
                  style={
                    isOpen
                      ? {
                          borderWidth: 1,
                          borderColor: theme.colors.line,
                          backgroundColor: theme.colors.bg,
                          borderRadius: theme.radii.lg,
                          padding: 12,
                        }
                      : undefined
                  }
                >
                  <Pressable
                    accessibilityRole="button"
                    aria-expanded={isOpen}
                    aria-disabled={!(ready && !isOpen)}
                    accessibilityLabel={`${i + 1}. ${t(`steps.${s}.title`)}${ready && !isOpen ? `, ${t("edit")}` : ""}`}
                    disabled={!(ready && !isOpen)}
                    onPress={() => setOpen(s)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
                  >
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        borderWidth: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        borderColor:
                          ready && !isOpen
                            ? theme.colors.text
                            : isOpen
                              ? theme.colors.red
                              : theme.colors.lineHi,
                        backgroundColor: ready && !isOpen ? theme.colors.text : "transparent",
                      }}
                    >
                      {ready && !isOpen ? (
                        <Icon name="check" size={13} strokeWidth={3} tone="bg" />
                      ) : (
                        <Text size={12} weight={700} tone={isOpen ? "redText" : "muted"}>
                          {i + 1}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text weight={700} size={15} tone={!isOpen && !ready ? "muted" : "text"}>
                        {t(`steps.${s}.title`)}
                      </Text>
                      {ready && !isOpen ? (
                        <Text size={12.5} tone="muted" numberOfLines={1}>
                          {summaryOf(s)}
                        </Text>
                      ) : null}
                    </View>
                    {ready && !isOpen ? (
                      <Text size={13} weight={700}>
                        {t("edit")}
                      </Text>
                    ) : null}
                  </Pressable>
                  {isOpen ? <View style={{ marginTop: 12 }}>{stepBody(s)}</View> : null}
                </View>
              );
            })}
          </View>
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
        recipient={recipient}
        address={address}
        city={city}
        govName={govName}
        mode={mode}
        fee={fee}
        totalText={totalText}
        filled={filled}
        arrives={expected ? t("slip.arrives", { day: dayWord }) : null}
        value={value}
        tier={storeTier}
      />

      <Sheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t("leave.title")}
        footer={
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              variant="secondary"
              label={t("leave.throw")}
              style={{ flex: 1 }}
              block
              onPress={() => {
                setLeaving(false);
                leave();
              }}
            />
            <Button
              label={t("leave.stay")}
              style={{ flex: 1 }}
              block
              onPress={() => setLeaving(false)}
            />
          </View>
        }
      >
        <Text tone="muted">{t("leave.text")}</Text>
      </Sheet>
      <GovSheet
        open={govOpen}
        onClose={() => setGovOpen(false)}
        value={gov}
        onPick={(code) => {
          setGov(code);
          setItem(GOV_KEY, code);
        }}
      />
      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={t("addOther", { store: group.store.name })}
        testID="checkout-others"
      >
        {others === null ? (
          <View style={{ gap: 8 }}>
            <Skeleton height={52} />
            <Skeleton height={52} />
          </View>
        ) : addableProducts(
            others,
            group.lines.map((l) => l.product.id),
          ).length === 0 ? (
          <Text tone="muted" size={13.5}>
            {t("addNone", { store: group.store.name })}
          </Text>
        ) : (
          <View style={{ gap: 2 }}>
            {addableProducts(
              others,
              group.lines.map((l) => l.product.id),
            ).map((p) => (
              <Pressable
                key={p.id}
                testID="checkout-other"
                accessibilityRole="button"
                accessibilityLabel={`${p.name}, ${formatDinars(p.promo_price ?? p.price, locale)} ${t("dt")}`}
                disabled={!!adding}
                onPress={() => void addOther(p.id)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  minHeight: 56,
                  paddingHorizontal: 8,
                  borderRadius: theme.radii.md,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  opacity: adding && adding !== p.id ? 0.5 : 1,
                })}
              >
                <ProductPhoto
                  url={p.photos[0]?.thumb_url ?? p.photos[0]?.url}
                  seed={p.id}
                  category={p.category_code}
                  size={40}
                />
                <Text weight={700} size={14} numberOfLines={2} style={{ flex: 1 }}>
                  {p.name}
                </Text>
                <Text face="mono" weight={700} size={13}>
                  {formatDinars(p.promo_price ?? p.price, locale)} {t("dt")}
                </Text>
                <Icon name="plus" size={16} tone="muted" />
              </Pressable>
            ))}
          </View>
        )}
      </Sheet>
    </Screen>
  );

  function summaryOf(s: Step): string {
    if (s === "product")
      return t("summary.product", {
        n: articleCount(group!),
        sub: formatDinars(group!.subtotal, locale),
      });
    if (s === "delivery")
      return [govName ?? "", mode ? t(`modes.${modeKey(mode)}.title`) : ""]
        .filter(Boolean)
        .join(" · ");
    if (s === "data") return t("summary.data");
    return "";
  }

  function stepBody(s: Step) {
    if (s === "product")
      return (
        <View style={{ gap: 12 }}>
          {group!.lines.map((l) => (
            <View
              key={l.id}
              style={{
                flexDirection: "row",
                gap: 12,
                padding: 12,
                borderRadius: theme.radii.lg,
                borderWidth: 1,
                borderColor: theme.colors.line,
                backgroundColor: theme.colors.panel,
                opacity: lineBusy === l.id ? 0.6 : 1,
              }}
            >
              <ProductPhoto
                url={l.product.photo?.thumb_url}
                seed={l.product.id}
                category={l.product.category_code}
                size={64}
              />
              <View style={{ flex: 1, gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                  <Text weight={700} size={14} style={{ flex: 1 }}>
                    {l.product.name}
                  </Text>
                  <Text face="mono" size={13}>
                    {formatDinars(l.line_total, locale)} {t("dt")}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("removeLine")}
                    hitSlop={8}
                    onPress={() => void editLine(l.id, () => removeLine(l.id))}
                    style={{
                      width: 32,
                      height: 32,
                      alignItems: "center",
                      justifyContent: "center",
                      marginTop: -6,
                    }}
                  >
                    <Icon name="close" size={15} tone="muted" />
                  </Pressable>
                </View>
                {(axes[l.product.id] ?? []).map((axis) => (
                  <View key={axis.code} style={{ gap: 6 }}>
                    <Text
                      size={12.5}
                      tone={l.missing_options.includes(axis.code) ? "warnText" : "muted"}
                    >
                      {axis.code === "colour" ? t("colour") : t("size")}
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {axis.values.map((v) => {
                        const on =
                          (l.options as Record<string, string> | null)?.[axis.code] === v.code;
                        const pick = () =>
                          void editLine(l.id, () =>
                            patchLine(l.id, {
                              options: {
                                ...((l.options ?? {}) as Record<string, string>),
                                [axis.code]: v.code,
                              },
                            }),
                          );
                        return axis.code === "colour" ? (
                          <Pressable
                            key={v.code}
                            accessibilityRole="radio"
                            accessibilityLabel={value(axis.code, v.code)}
                            aria-checked={on}
                            aria-disabled={!v.in_stock}
                            disabled={!v.in_stock}
                            onPress={pick}
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 22,
                              borderWidth: 2,
                              borderColor: on ? theme.colors.text : theme.colors.line,
                              padding: 3,
                              opacity: v.in_stock ? 1 : 0.4,
                            }}
                          >
                            {/* the product's own colour (data), not a theme colour */}
                            <View
                              style={{
                                flex: 1,
                                borderRadius: 18,
                                backgroundColor: v.hex ?? theme.colors.panel2,
                              }}
                            />
                          </Pressable>
                        ) : (
                          <Pressable
                            key={v.code}
                            accessibilityRole="radio"
                            accessibilityLabel={value(axis.code, v.code)}
                            aria-checked={on}
                            aria-disabled={!v.in_stock}
                            disabled={!v.in_stock}
                            onPress={pick}
                            style={{
                              minWidth: 44,
                              height: 44,
                              paddingHorizontal: 10,
                              borderRadius: theme.radii.sm,
                              borderWidth: 1,
                              alignItems: "center",
                              justifyContent: "center",
                              borderColor: on ? theme.colors.text : theme.colors.line,
                              backgroundColor: on ? theme.colors.panel2 : "transparent",
                              opacity: v.in_stock ? 1 : 0.4,
                            }}
                          >
                            <Text
                              face="mono"
                              size={13}
                              weight={on ? 700 : 400}
                              style={
                                v.in_stock ? undefined : { textDecorationLine: "line-through" }
                              }
                            >
                              {value(axis.code, v.code)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
                <Text size={12.5} tone="muted">
                  {t("quantity")}
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8,
                    marginTop: -4,
                  }}
                >
                  <StepButton
                    icon="minus"
                    label={t("less")}
                    disabled={l.quantity <= 1}
                    onPress={() =>
                      void editLine(l.id, () => patchLine(l.id, { quantity: l.quantity - 1 }))
                    }
                  />
                  <Text face="mono" size={15} weight={700} style={{ minWidth: 24 }} align="center">
                    {l.quantity}
                  </Text>
                  <StepButton
                    icon="plus"
                    label={t("more")}
                    onPress={() =>
                      void editLine(l.id, () => patchLine(l.id, { quantity: l.quantity + 1 }))
                    }
                  />
                  {!l.in_stock ? (
                    <Text size={12.5} tone="redText">
                      {t("outOfStock")}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
          ))}
          <Pressable
            testID="checkout-add-other"
            accessibilityRole="button"
            onPress={() => setAddOpen(true)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              alignSelf: "flex-start",
              gap: 6,
              minHeight: 44,
              paddingHorizontal: 12,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: theme.colors.lineHi,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Icon name="plus" size={14} strokeWidth={2.4} />
            <Text size={13} weight={700} style={{ flexShrink: 1 }}>
              {t("addOther", { store: group!.store.name })}
            </Text>
          </Pressable>
          <Text size={12.5} tone="muted">
            {t("oneStore")}
          </Text>
        </View>
      );

    if (s === "delivery")
      return (
        <View style={{ gap: 12 }}>
          <Kicker header tone="muted">
            {t("how")}
          </Kicker>
          <View accessibilityRole="radiogroup" accessibilityLabel={t("how")} style={{ gap: 8 }}>
            {modes.map((m) => {
              const on = mode === m.code;
              const disabled = !!gov && !m.delivered && m.code !== "pickup";
              return (
                <Pressable
                  key={m.code}
                  testID={`mode-${m.code}`}
                  accessibilityRole="radio"
                  aria-checked={on}
                  aria-disabled={disabled}
                  disabled={disabled}
                  onPress={() => setMode(m.code)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    padding: 12,
                    minHeight: 56,
                    borderRadius: theme.radii.lg,
                    borderWidth: 1,
                    borderColor: on ? theme.colors.text : theme.colors.line,
                    backgroundColor: on || pressed ? theme.colors.panel2 : "transparent",
                    opacity: disabled ? 0.5 : 1,
                  })}
                >
                  <Icon
                    name={m.code === "pickup" ? "storefront" : m.code === "own" ? "van" : "truck"}
                    size={18}
                    tone="muted"
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text weight={700} size={14}>
                      {t(`modes.${modeKey(m.code)}.title`)}
                    </Text>
                    <Text size={12.5} tone="muted">
                      {!gov || m.delivered || m.code === "pickup"
                        ? t(`modes.${modeKey(m.code)}.text`)
                        : t("notDelivered")}
                    </Text>
                  </View>
                  {m.fee !== null ? (
                    <Text face="mono" weight={700} size={13}>
                      {formatDinars(m.fee, locale)} {t("dt")}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          {mode !== "pickup" ? (
            <>
              <Kicker header tone="muted">
                {t("where")}
              </Kicker>
              <SelectField
                testID="checkout-governorate"
                label={t("governorate")}
                value={govName}
                placeholder={t("governorate")}
                onPress={() => setGovOpen(true)}
              />
              <Input
                testID="checkout-city"
                label={t("city")}
                value={city}
                onChangeText={setCity}
                autoComplete="postal-address-locality"
                textContentType="addressCity"
              />
              <Input
                testID="checkout-address"
                label={t("address")}
                value={address}
                onChangeText={setAddress}
                autoComplete="street-address"
                textContentType="fullStreetAddress"
              />
            </>
          ) : (
            <View
              testID="checkout-pickup"
              style={[box(theme), { flexDirection: "row", alignItems: "flex-start", gap: 10 }]}
            >
              <View style={{ paddingTop: 2 }}>
                <Icon name="mapPin" size={16} tone="muted" />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text weight={700} size={13.5}>
                  {shop?.address
                    ? t("pickup.at", {
                        address: [
                          shop.address,
                          shop.governorate
                            ? name(shop.governorate.name as Names, shop.governorate.code)
                            : "",
                        ]
                          .filter(Boolean)
                          .join(", "),
                      })
                    : t("pickup.atShop", { store: group!.store.name })}
                </Text>
                <ShopHours hours={shop?.hours ?? null} />
                <Text size={13}>{t("pickup.ready")}</Text>
                {shop?.maps_url ? (
                  <Button
                    testID="checkout-pickup-map"
                    variant="ghost"
                    size="sm"
                    icon="mapPin"
                    label={t("pickup.map")}
                    onPress={() => void Linking.openURL(shop.maps_url!)}
                    style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
                  />
                ) : null}
              </View>
            </View>
          )}
          <Kicker header tone="muted">
            {t("forWhom")}
          </Kicker>
          <Input
            testID="checkout-recipient"
            label={mode === "pickup" ? t("pickup.recipient") : t("recipient")}
            value={recipient}
            onChangeText={setRecipient}
            autoComplete="name"
            textContentType="name"
          />
          <Input
            label={t("phone2")}
            value={phone2}
            onChangeText={setPhone2}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
          />
          {basket?.phone_masked ? (
            <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
              <Icon name="check" size={13} tone="green" />
              <Text size={12.5} tone="textSoft" style={{ flex: 1 }}>
                {t("phoneGoes", { phone: basket.phone_masked })}
              </Text>
            </View>
          ) : null}
          <Kicker header tone="muted">
            {t("noteK")}
          </Kicker>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {NOTE_CHOICES.map((k) => (
              <Pill
                size="lg"
                key={k}
                label={t(`notes.${k}`)}
                on={note === t(`notes.${k}`)}
                onPress={() => setNote(t(`notes.${k}`))}
              />
            ))}
          </View>
          <Input
            value={note}
            onChangeText={(v) => setNote(v.slice(0, NOTE_MAX))}
            placeholder={t("notePh")}
            accessibilityLabel={t("noteK")}
            maxLength={NOTE_MAX}
            multiline
          />
        </View>
      );

    if (s === "data")
      return (
        <View style={{ gap: 12 }}>
          <View style={box(theme)}>
            <Kicker header tone="green">
              {t("sees.k")}
            </Kicker>
            {SEES.map((k) => (
              <View key={k} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                <Icon name="check" size={13} tone="green" />
                <Text size={13} style={{ flex: 1 }}>
                  <Text size={13} weight={700}>
                    {t(`sees.${k}.b`)}
                  </Text>{" "}
                  <Text size={13} tone="muted">
                    {t(`sees.${k}.text`)}
                  </Text>
                </Text>
              </View>
            ))}
          </View>
          <View style={box(theme)}>
            <Kicker header tone="muted">
              {t("never.k")}
            </Kicker>
            {NEVER_SEES.map((k) => (
              <View key={k} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                <Icon name="close" size={13} tone="muted" />
                <Text size={13} tone="muted" style={{ flex: 1 }}>
                  {t(`never.${k}`)}
                </Text>
              </View>
            ))}
          </View>
          <Text size={12.5} tone="muted">
            {t("dataNote")}
          </Text>
          <CheckRow
            testID="checkout-consent"
            checked={consent}
            onChange={setConsent}
            label={t("consent", { store: group!.store.name })}
          />
        </View>
      );

    return (
      <View style={{ gap: 12 }}>
        <View style={[box(theme), { gap: 6 }]}>
          {(
            [
              ["recap.products", summaryOf("product")],
              [
                "recap.delivery",
                `${mode ? t(`modes.${modeKey(mode)}.title`) : "—"}${fee !== null ? ` · ${formatDinars(fee, locale)} ${t("dt")}` : ""}`,
              ],
              ["recap.arrives", dayWord],
              ["recap.at", [recipient, city].filter(Boolean).join(" · ")],
            ] as const
          ).map(([k, v]) => (
            <View key={k} style={{ flexDirection: "row", gap: 10 }}>
              <Text size={13} tone="muted" style={{ flex: 1 }}>
                {t(k)}
              </Text>
              <Text size={13} weight={700} style={{ flexShrink: 1 }}>
                {v}
              </Text>
            </View>
          ))}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 6 }}>
            <Text size={13} weight={700} style={{ flex: 1 }}>
              {t("recap.toCourier")}
            </Text>
            <PriceTag amount={totalText} unit={t("dt")} size="sm" />
          </View>
        </View>
        <View style={{ gap: 8 }}>
          {RULES.map((k) => (
            <View key={k} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
              <Icon name="check" size={13} tone="muted" />
              <Text size={13} style={{ flex: 1 }}>
                <Text size={13} weight={700}>
                  {t(`rules.${k}.b`, { store: group!.store.name })}
                </Text>{" "}
                <Text size={13} tone="muted">
                  {t(`rules.${k}.text`, { store: group!.store.name })}
                </Text>
              </Text>
            </View>
          ))}
        </View>
        <View style={[box(theme), { borderColor: theme.colors.warnText, gap: 8 }]}>
          <Kicker header tone="warnText">
            {t("missed.k")}
          </Kicker>
          <Text face="display" weight={700} size={16}>
            {t("missed.title")}
          </Text>
          {(["call", "nobody"] as const).map((k, i) => (
            <View key={k} style={{ flexDirection: "row", gap: 8 }}>
              <Text size={13} weight={700}>
                {i + 1}.
              </Text>
              <Text size={13} style={{ flex: 1 }}>
                <Text size={13} weight={700}>
                  {t(`missed.${k}.b`)}
                </Text>{" "}
                <Text size={13} tone="muted">
                  {t(`missed.${k}.text`)}
                </Text>
              </Text>
            </View>
          ))}
          <Text size={13} tone="muted">
            {t("missed.free")}
          </Text>
          <CheckRow
            testID="checkout-commitment"
            checked={commitment}
            onChange={setCommitment}
            label={t("commitment", { day: dayWord, phone: basket?.phone_masked ?? "" })}
          />
        </View>
      </View>
    );
  }
}

/** − / + of the quantity: 44 px targets. */
function StepButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: "minus" | "plus";
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={!!disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: theme.radii.sm,
        borderWidth: 1,
        borderColor: theme.colors.line,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Icon name={icon} size={16} />
    </Pressable>
  );
}

/** The order slip that fills itself (de / pour / quoi / quand), its total and its stamp. */
function Slip({
  group,
  placed,
  recipient,
  address,
  city,
  govName,
  mode,
  fee,
  totalText,
  filled,
  arrives,
  value,
  tier,
}: {
  group: BasketGroup;
  placed: PlacedOrder | null;
  recipient: string;
  address: string;
  city: string;
  govName: string | null;
  mode: string | null;
  fee: string | null;
  totalText: string;
  filled: number;
  arrives: string | null;
  value: (axis: string, code: string) => string;
  /** The store's level (its evidence tier), as a dot beside its name. */
  tier: string | null;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const theme = useTheme();
  const [stamp] = useState(() => new Animated.Value(placed ? 1 : 0));
  useEffect(() => {
    if (!placed) return;
    if (theme.reducedMotion) {
      stamp.setValue(1);
      return;
    }
    Animated.spring(stamp, {
      toValue: 1,
      friction: 5,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [placed, stamp, theme.reducedMotion]);
  const row = (k: string, body: ReactNode) => (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <Text caps size={11} tone="muted" style={{ width: 52, paddingTop: 2 }}>
        {t(k)}
      </Text>
      <View style={{ flex: 1 }}>{body}</View>
    </View>
  );
  return (
    <Card
      testID="order-slip"
      accessibilityLabel={t("slip.k")}
      style={{ borderStyle: "dashed", borderColor: theme.colors.lineHi, gap: 12 }}
    >
      <View>
        <Kicker header tone="redText">
          {t("slip.k")}
        </Kicker>
        <Text face="mono" weight={700} size={14}>
          {placed ? placed.reference : t("slip.number")}
        </Text>
      </View>
      {row("slip.from", <StoreLine store={group.store} tier={tier} />)}
      {row(
        "slip.to",
        recipient || address || city ? (
          <>
            <Text weight={700}>{recipient}</Text>
            <Text tone="muted" size={13}>
              {[city, govName ?? ""].filter(Boolean).join(", ")}
            </Text>
          </>
        ) : (
          <Dots />
        ),
      )}
      {row(
        "slip.what",
        <View style={{ gap: 6 }}>
          {group.lines.map((l) => (
            <View key={l.id} style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text size={13.5}>
                  {l.quantity} × {l.product.name}
                </Text>
                <Text size={11.5} tone="muted">
                  {Object.entries(l.options ?? {})
                    .map(([a, v]) => value(a, String(v)))
                    .join(", ")}
                </Text>
              </View>
              <Text face="mono" size={13}>
                {formatDinars(l.line_total, locale)}
              </Text>
            </View>
          ))}
        </View>,
      )}
      {row(
        "slip.when",
        mode ? (
          <>
            <Text weight={700}>{arrives ?? t(`modes.${modeKey(mode)}.title`)}</Text>
            <Text tone="muted" size={13}>
              {t(`modes.${modeKey(mode)}.title`)}
              {fee !== null ? ` · ${formatDinars(fee, locale)} ${t("dt")}` : ""}
            </Text>
          </>
        ) : (
          <Dots />
        ),
      )}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
          paddingTop: 10,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text caps size={11} tone="muted">
            {t("slip.toCourier")}
          </Text>
          {fee !== null ? (
            <Text size={12} tone="muted">
              {t("slip.split", {
                sub: formatDinars(group.subtotal, locale),
                fee: formatDinars(fee, locale),
              })}
            </Text>
          ) : null}
        </View>
        <PriceTag amount={totalText} unit={t("dt")} />
      </View>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Text size={11.5} tone="muted" style={{ flex: 1 }}>
            {t("slip.filled", { n: filled })}
          </Text>
          <Text size={11.5} tone="muted">
            {t("slip.nothingNow")}
          </Text>
        </View>
        <View
          style={{ flexDirection: "row", gap: 4 }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: i < filled ? theme.colors.text : theme.colors.line,
              }}
            />
          ))}
        </View>
      </View>
      <Animated.View
        testID="order-stamp"
        style={{
          height: 64,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderStyle: "dashed",
          alignItems: "center",
          justifyContent: "center",
          borderColor: placed ? theme.colors.green : theme.colors.line,
          transform: placed
            ? [
                { rotate: "-4deg" },
                { scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [1.6, 1] }) },
              ]
            : [],
          opacity: placed ? stamp : 1,
        }}
      >
        <Text caps size={11} tone={placed ? "green" : "muted"}>
          {placed ? t("slip.stamp") : t("slip.stampEmpty")}
        </Text>
      </Animated.View>
    </Card>
  );
}

function Dots() {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 112,
        height: 12,
        borderBottomWidth: 1,
        borderStyle: "dotted",
        borderColor: theme.colors.lineHi,
      }}
    />
  );
}

/** "C'est fait": what happens next, the phone to keep near. */
function Done({ store, dayWord }: { store: string; dayWord: string }) {
  const t = useTranslations("checkout");
  const theme = useTheme();
  return (
    <View testID="checkout-done" style={{ gap: 10 }}>
      <Kicker header tone="green">
        {t("done.k")}
      </Kicker>
      <Text face="display" weight={700} size={21}>
        {t("done.title", { store })}
      </Text>
      <Text size={13.5} tone="muted">
        {t("done.text")}
      </Text>
      <View style={{ gap: 10, marginTop: 4 }}>
        {NEXT_STEPS.map((k, i) => (
          <View key={k} style={{ flexDirection: "row", gap: 10 }}>
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                borderWidth: 1,
                borderColor: i === 0 ? theme.colors.red : theme.colors.lineHi,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text size={11.5} weight={700} tone={i === 0 ? "redText" : "muted"}>
                {i + 1}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text weight={700} size={13.5}>
                {t(`done.next.${k}.b`, { store })}
              </Text>
              <Text size={13} tone="muted">
                {t(`done.next.${k}.text`, { day: dayWord })}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <View style={warnBox(theme)}>
        <Text size={13}>{t("done.phone", { day: dayWord, store })}</Text>
      </View>
    </View>
  );
}

const box = (theme: ReturnType<typeof useTheme>) => ({
  gap: 8,
  padding: 12,
  borderRadius: theme.radii.lg,
  borderWidth: 1,
  borderColor: theme.colors.line,
});

const warnBox = (theme: ReturnType<typeof useTheme>) => ({
  padding: 12,
  borderRadius: theme.radii.lg,
  borderWidth: 1,
  borderColor: theme.colors.warnText,
  backgroundColor: theme.colors.warnBg,
});
