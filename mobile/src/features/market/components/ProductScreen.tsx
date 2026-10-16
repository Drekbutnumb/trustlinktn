/**
 * One product, full screen (the website's product window `?p=<id>` and its page `/products/<id>`):
 * photos on black ("La boutique" or "Les acheteurs"), the store with its level, numbers, follow,
 * full report and public disputes, the price on its tag and its history, "Reçu comme sur la photo",
 * options that know the stock, the delivery to the reader's governorate and the total for the
 * delivery person, the description, hashtags (a tap searches), the sheet, the size guide, the
 * thread, the store's other products. The top bar shares (a community, the link, another app),
 * saves and reports; opened from the Marché, it walks its list (‹ › or a swipe). The main actions
 * stay at the bottom: add to the basket, order.
 */
import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, RefreshControl, ScrollView, Share, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import {
  Button,
  Card,
  Chip,
  Divider,
  EmptyState,
  Header,
  Icon,
  IconButton,
  Label,
  ListRow,
  Screen,
  SectionLabel,
  Sheet,
  Skeleton,
  Text,
  Title,
  tick,
  useToast,
} from "@/components/ui";
import { ApiError, useMe } from "@/lib/api";
import { webOrigin } from "@/lib/config";
import { useAppLocale, useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars, totalOf } from "@/lib/money";
import { checkoutHref, productHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  getProduct,
  openQuestion,
  putBasketLine,
  recordViews,
  saveProduct,
  setAlert,
  type Product,
} from "../api";
import { PROMISES, SWIPE, type GalleryKind } from "../data";
import { useBasketCount, useGovernorate, useMarketReference } from "../hooks";
import {
  communityShareHref,
  isAvailable,
  priceStory,
  productUrl,
  swipeStep,
  termParts,
  type VariantCell,
} from "../logic";
import { WALK_PARAM, WALK_VALUE, walkList } from "../walk";
import { neighbours } from "../web/rules";
import { AsPicturedMeter } from "./AsPictured";
import { BasketSheet } from "./BasketSheet";
import { Gallery } from "./Gallery";
import { ColourDot, usePriceTag } from "./parts";
import { ReportSheet } from "./Report";
import { GovernorateSheet } from "./sheets";
import { SizeGuide } from "./SizeGuide";
import { StoreBlock } from "./StoreBlock";
import { Thread } from "./Thread";

type Busy = "basket" | "order" | "ask" | null;
type Open = "gov" | "basket" | "share" | "report" | null;

export function ProductScreen({
  id,
  focus = null,
  walk = false,
}: {
  id: string;
  focus?: "thread" | null;
  /** Opened from the Marché: previous / next over its list. */
  walk?: boolean;
}) {
  const t = useTranslations("market.window");
  const tm = useTranslations("market");
  const app = useTranslations("app.market");
  const common = useTranslations("common.actions");
  const errorWords = useTranslations("errors.codes");
  const locale = useLocale();
  const { rtl } = useAppLocale();
  const price = usePriceTag();
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const { me } = useMe();
  const signedIn = me !== null;
  const { labels, governorates, govName } = useMarketReference();
  const { gov, pick } = useGovernorate(signedIn);
  const basketCount = useBasketCount(signedIn, gov);

  const [product, setProduct] = useState<Product | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [photo, setPhoto] = useState(0);
  const [gallery, setGallery] = useState<GalleryKind>("shop");
  const [saved, setSaved] = useState(false);
  const [alertOn, setAlertOn] = useState(false);
  const [reported, setReported] = useState(false);
  const [copied, setCopied] = useState(false);
  // The options chosen here go to the basket; what is left empty is chosen on the ordering page.
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [inBasket, setInBasket] = useState(false);
  const [basketError, setBasketError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [open, setOpen] = useState<Open>(null);
  const scroll = useRef<ScrollView>(null);
  const threadY = useRef<number | null>(null);
  const bodyY = useRef(0);
  const focused = useRef(false);
  const loadedFor = useRef<string | null>(null);

  // the Marché's list behind (decision "Marché v2"): ‹ › and a swipe go to its neighbours
  const near = neighbours(walk ? walkList() : [], id);
  const walking = walk && near.pos > 0 && near.total > 1;
  const goTo = useCallback((to: string | null) => {
    if (!to) return;
    router.replace(`${productHref(to)}?${WALK_PARAM}=${WALK_VALUE}` as Href);
  }, []);
  const { prev, next } = near;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 24 && Math.abs(g.dx) > SWIPE.slope * Math.abs(g.dy),
        onPanResponderTerminationRequest: () => true,
        onPanResponderRelease: (_, g) => {
          const step = swipeStep(g.dx, g.dy, rtl);
          const to = step === 1 ? next : step === -1 ? prev : null;
          if (!to) return;
          tick();
          goTo(to);
        },
      }),
    [prev, next, rtl, goTo],
  );

  useEffect(() => {
    const c = new AbortController();
    getProduct(id, gov || null, c.signal).then(
      (p) => {
        setProduct(p);
        setFailed(null);
        if (!p.viewer.is_owner && loadedFor.current !== p.id) {
          recordViews({ place: "product_window", opened_id: p.id, governorate: gov || null });
        }
        setSaved(p.viewer.saved);
        setAlertOn(p.viewer.alert);
        if (loadedFor.current !== p.id) {
          setPhoto(0);
          setGallery("shop");
        }
        loadedFor.current = p.id;
        setRefreshing(false);
      },
      (e: unknown) => {
        if (c.signal.aborted) return;
        setFailed(e instanceof ApiError ? e.code : "error");
        setRefreshing(false);
      },
    );
    return () => c.abort();
  }, [id, gov, round]);

  const scrollToThread = useCallback(() => {
    if (threadY.current === null) return;
    scroll.current?.scrollTo({
      y: Math.max(0, threadY.current - 8),
      animated: !theme.reducedMotion,
    });
  }, [theme.reducedMotion]);

  const onRefresh = () => {
    setRefreshing(true);
    setRound((n) => n + 1);
    basketCount.refresh();
  };

  const errorText = (code: string) =>
    errorWords.has(code as never) ? errorWords(code as never) : t("basketFailed");

  const addToBasket = async (then?: () => void) => {
    if (!product || busy) return;
    setBasketError(null);
    setBusy(then ? "order" : "basket");
    try {
      await putBasketLine(product.id, chosen, 1);
      setInBasket(true);
      basketCount.refresh();
      if (then) then();
      else toast.show(t("inBasket"), "success");
    } catch (e) {
      setBasketError(e instanceof ApiError ? e.code : "error");
    } finally {
      setBusy(null);
    }
  };

  const askStore = async () => {
    if (!product || busy) return;
    setBasketError(null);
    setBusy("ask");
    try {
      const c = await openQuestion(product.id);
      router.push(`${ROUTES.messages}?c=${encodeURIComponent((c as { id: string }).id)}` as Href);
    } catch (e) {
      setBasketError(e instanceof ApiError ? e.code : "error");
    } finally {
      setBusy(null);
    }
  };

  const url = productUrl(webOrigin(), id);
  const copyLink = async () => {
    try {
      await Clipboard.setStringAsync(url);
      setCopied(true);
      toast.show(t("copied"), "success");
    } catch {
      // the clipboard refused: nothing copied, nothing said
    }
  };

  const topEnd = (
    <View style={{ flexDirection: "row" }}>
      <IconButton
        icon="share"
        iconSize={20}
        label={t("share")}
        testID="product-share"
        onPress={() => setOpen("share")}
      />
      {signedIn && product ? (
        <IconButton
          icon="bookmark"
          iconSize={20}
          testID="product-save"
          label={saved ? t("saved") : t("save")}
          on={saved}
          fill={saved}
          onPress={async () => {
            setSaved(!saved);
            await saveProduct(product.id, !saved).catch(() => setSaved(saved));
          }}
        />
      ) : null}
      {signedIn && product && !product.viewer.is_owner ? (
        <IconButton
          icon="flag"
          iconSize={19}
          testID="product-report"
          label={t("report")}
          disabled={reported}
          tone={reported ? "muted" : "text"}
          onPress={() => setOpen("report")}
        />
      ) : null}
      {signedIn ? (
        <IconButton
          icon="bag"
          iconSize={20}
          label={tm("basketButton")}
          count={basketCount.count}
          testID="basket-button"
          onPress={() => setOpen("basket")}
        />
      ) : null}
    </View>
  );

  const header = (
    <Header
      back
      backLabel={app("back")}
      fallback="/home"
      title={t("pageTitle")}
      titleSize={22}
      end={topEnd}
    />
  );

  const shareSheet = (
    <Sheet
      open={open === "share"}
      onClose={() => setOpen(null)}
      title={t("share")}
      testID="product-share-sheet"
    >
      <View>
        <ListRow
          icon="users"
          title={t("shareCommunity")}
          chevron={false}
          onPress={() => {
            setOpen(null);
            router.push(communityShareHref(id) as Href);
          }}
        />
        <Divider inset={44} />
        <ListRow
          icon={copied ? "check" : "copy"}
          title={copied ? t("copied") : t("copy")}
          chevron={false}
          onPress={() => void copyLink()}
        />
        <Divider inset={44} />
        <ListRow
          icon="share"
          title={app("shareApps")}
          chevron={false}
          onPress={() =>
            void Share.share({
              message: product ? `${product.name}\n${url}` : url,
              url,
              title: product?.name,
            })
          }
        />
      </View>
    </Sheet>
  );

  if (failed && !product) {
    return (
      <Screen scroll={false} edges={["top", "bottom"]} contentStyle={{ paddingBottom: 0 }}>
        {header}
        <View testID="product-missing">
          <EmptyState
            icon="tag"
            title={failed === "product_not_found" ? t("missing") : t("failed")}
            action={
              failed === "product_not_found" ? (
                <Button
                  label={tm("pageTitle")}
                  variant="secondary"
                  onPress={() => router.replace(ROUTES.market as Href)}
                />
              ) : (
                <Button
                  label={common("retry")}
                  variant="secondary"
                  onPress={() => setRound((n) => n + 1)}
                />
              )
            }
          />
        </View>
        {shareSheet}
      </Screen>
    );
  }

  if (!product) {
    return (
      <Screen scroll={false} edges={["top", "bottom"]} contentStyle={{ paddingBottom: 0 }}>
        {header}
        <View style={{ gap: 12 }} accessibilityLabel={t("loading")}>
          <Skeleton height={340} radius={theme.radii.lg} />
          <Skeleton height={22} width="70%" />
          <Skeleton height={32} width="40%" />
          <Skeleton height={90} />
        </View>
        {shareSheet}
      </Screen>
    );
  }

  const story = priceStory(product.price_history);
  const orderable = product.orderable !== false;
  const delivery = product.delivery;
  const total = totalOf(
    product.promo_price ?? product.price,
    delivery?.delivered ? delivery.fee : null,
  );
  const cells = (product.variants ?? []) as VariantCell[];
  const store = product.store;
  const terms = termParts(product.terms);
  const sheet = [...product.facts, ...product.extra_lines];
  const buyerPhotos = product.buyer_photos ?? [];

  const footer = (
    <View style={{ gap: 8 }}>
      {basketError ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {errorText(basketError)}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text size={12} tone="muted">
            {t("toCourierShort")}
          </Text>
          <Text face="mono" weight={700} size={18} testID="footer-total">
            {formatDinars(total, locale)} {t("dt")}
          </Text>
        </View>
        <IconButton icon="message" iconSize={20} label={t("ask")} onPress={scrollToThread} />
      </View>
      {product.viewer.is_owner || product.sold_out ? null : !orderable ? (
        <Text size={12.5} weight={700} tone="warnText" testID="not-orderable">
          {t("notOrderable")}
        </Text>
      ) : signedIn ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            testID="add-to-basket"
            variant="secondary"
            size="lg"
            icon={inBasket ? "check" : "bag"}
            label={inBasket ? t("inBasket") : t("addToBasket")}
            loading={busy === "basket"}
            aria-selected={inBasket}
            style={{ flex: 1 }}
            onPress={() => void addToBasket()}
          />
          <Button
            testID="order-now"
            size="lg"
            label={t("order")}
            loading={busy === "order"}
            onPress={() =>
              void addToBasket(() => router.push(checkoutHref(store.profile_id) as Href))
            }
          />
        </View>
      ) : (
        <Button
          size="lg"
          block
          label={t("signInToOrder")}
          onPress={() => router.push(ROUTES.signIn as Href)}
        />
      )}
    </View>
  );

  return (
    <Screen
      scroll={false}
      edges={["top", "bottom"]}
      footer={footer}
      contentStyle={{ paddingHorizontal: 0, paddingBottom: 0, gap: 0 }}
    >
      <View style={{ paddingHorizontal: 16 }}>{header}</View>
      <ScrollView
        ref={scroll}
        testID="product-window"
        contentContainerStyle={{ paddingBottom: 28, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.red}
            colors={[theme.colors.red]}
            progressBackgroundColor={theme.colors.panel2}
          />
        }
      >
        {walking ? (
          <View
            testID="product-walk"
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              paddingHorizontal: 16,
            }}
          >
            <IconButton
              testID="product-prev"
              icon="arrowLeft"
              iconSize={18}
              variant="outline"
              label={t("prev")}
              disabled={!near.prev}
              onPress={() => goTo(near.prev)}
            />
            <Text face="mono" size={12.5} tone="muted" style={{ minWidth: 64 }} align="center">
              {t("pos", { pos: near.pos, total: near.total })}
            </Text>
            <IconButton
              testID="product-next"
              icon="arrowRight"
              iconSize={18}
              variant="outline"
              label={t("next")}
              disabled={!near.next}
              onPress={() => goTo(near.next)}
            />
          </View>
        ) : null}
        <Gallery
          product={product}
          index={photo}
          onIndex={setPhoto}
          kind={gallery}
          onKind={setGallery}
        />

        <View
          style={{ paddingHorizontal: 16, gap: 14 }}
          onLayout={(e) => (bodyY.current = e.nativeEvent.layout.y)}
          {...(walking ? pan.panHandlers : null)}
        >
          {/* the store: its page, how it was verified, its level and numbers, its disputes */}
          <StoreBlock
            product={product}
            signedIn={signedIn}
            busyAsk={busy === "ask"}
            onAsk={() => void askStore()}
          />

          <View style={{ gap: 8 }}>
            <Title size={23} accessibilityRole="header">
              {product.name}
            </Title>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <PriceTag {...price(product.price, product.promo_price)} />
              {product.promo_price ? (
                <Text
                  face="mono"
                  size={12.5}
                  tone="muted"
                  style={{ textDecorationLine: "line-through" }}
                >
                  {formatDinars(product.price, locale)}
                </Text>
              ) : null}
              {story.points.length > 1 ? (
                <View
                  testID="price-history"
                  style={{
                    borderWidth: 1,
                    borderColor: story.dropped ? theme.colors.okLine : theme.colors.line,
                    borderRadius: theme.radii.xs,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                  }}
                >
                  <Text face="mono" size={11.5} tone={story.dropped ? "green" : "textSoft"}>
                    {story.dropped ? "↓ " : ""}
                    {t("history", {
                      prices: story.points.map((h) => formatDinars(h.price, locale)).join(" → "),
                    })}
                  </Text>
                </View>
              ) : null}
              {product.sold_out ? <Chip label={tm("soldOut")} variant="neutral" size="sm" /> : null}
            </View>
            <AsPicturedMeter
              data={product.as_pictured}
              size="md"
              why="link"
              onBuyers={() => {
                setGallery("buyers");
                setPhoto(0);
                scroll.current?.scrollTo({ y: 0, animated: !theme.reducedMotion });
              }}
              buyersLabel={buyerPhotos.length ? t("buyersLink") : t("buyersNone")}
            />
            {reported ? (
              <Text size={12.5} tone="muted" accessibilityRole="alert">
                {t("reported")}
              </Text>
            ) : null}
            <Text size={12.5} tone="muted">
              {labels.category(product.category_code)} · {labels.condition(product.condition_code)}
              {product.warranty_months ? ` · ${t("warranty", { n: product.warranty_months })}` : ""}
            </Text>
          </View>

          {product.axes.map((axis) => {
            const picked = chosen[axis.code];
            return (
              <View key={axis.code} style={{ gap: 8 }} testID={`axis-${axis.code}`}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Label>{labels.axis(axis.code)}</Label>
                  {picked ? (
                    <Text size={13} weight={600}>
                      {labels.value(axis.code, picked)}
                    </Text>
                  ) : null}
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {axis.values.map((v) => {
                    const on = picked === v.code;
                    const free = isAvailable(cells, chosen, axis.code, v.code);
                    const name = labels.value(axis.code, v.code);
                    const pickIt = () => {
                      setInBasket(false);
                      setChosen((c) => ({ ...c, [axis.code]: v.code }));
                    };
                    return axis.code === "colour" ? (
                      <Pressable
                        key={v.code}
                        accessibilityRole="button"
                        accessibilityLabel={name}
                        aria-selected={on}
                        aria-disabled={!free}
                        disabled={!free}
                        onPress={pickIt}
                        style={{
                          width: 44,
                          height: 44,
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: free ? 1 : 0.35,
                        }}
                      >
                        <ColourDot hex={v.hex} size={24} on={on} />
                      </Pressable>
                    ) : (
                      <Pressable
                        key={v.code}
                        accessibilityRole="button"
                        aria-selected={on}
                        aria-disabled={!free}
                        disabled={!free}
                        onPress={pickIt}
                        style={{
                          minWidth: 44,
                          height: 44,
                          paddingHorizontal: 10,
                          alignItems: "center",
                          justifyContent: "center",
                          borderWidth: 1,
                          borderColor: on ? theme.colors.text : theme.colors.line,
                          borderRadius: theme.radii.sm,
                          backgroundColor: on ? theme.colors.text : "transparent",
                        }}
                      >
                        <Text
                          face="mono"
                          size={13}
                          weight={on ? 700 : 400}
                          tone={on ? "bg" : free ? "text" : "muted"}
                          style={free ? undefined : { textDecorationLine: "line-through" }}
                        >
                          {name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}

          {product.sold_out && signedIn ? (
            <Button
              testID="product-alert"
              variant="secondary"
              icon="bell"
              label={alertOn ? t("alertOn") : t("alert")}
              aria-selected={alertOn}
              onPress={async () => {
                setAlertOn(!alertOn);
                await setAlert(product.id, !alertOn).catch(() => setAlertOn(alertOn));
              }}
            />
          ) : null}

          {/* delivery to the reader's governorate, and the only money that ever changes hands */}
          <Card testID="product-delivery">
            <View style={{ gap: 10 }}>
              {delivery ? (
                delivery.delivered ? (
                  <>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Icon name="truck" size={15} />
                      <Text size={13.5} style={{ flex: 1 }}>
                        {t("deliveredTo", { gov: govName(delivery.governorate) })}
                      </Text>
                      <Text face="mono" size={12.5}>
                        {t("delay", {
                          n: delivery.delay_days ?? 0,
                          fee: formatDinars(delivery.fee, locale),
                        })}
                      </Text>
                    </View>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "baseline",
                        gap: 8,
                        borderTopWidth: 1,
                        borderTopColor: theme.colors.line2,
                        paddingTop: 10,
                      }}
                    >
                      <Text size={13.5} style={{ flex: 1 }}>
                        {t("toCourier")}
                      </Text>
                      <Text face="mono" weight={700} size={19}>
                        {formatDinars(
                          totalOf(product.promo_price ?? product.price, delivery.fee),
                          locale,
                        )}{" "}
                        {t("dt")}
                      </Text>
                    </View>
                  </>
                ) : (
                  <Text size={13.5} tone="muted">
                    {t("notDelivered", { gov: govName(delivery.governorate) })}
                  </Text>
                )
              ) : (
                <Text size={13.5} tone="muted">
                  {t("pickGov")}
                </Text>
              )}
              <Button
                testID="product-governorate"
                variant="outline"
                size="sm"
                icon="mapPin"
                label={`${tm("deliveredTo")} : ${gov ? govName(gov) : tm("pickGov")}`}
                onPress={() => setOpen("gov")}
              />
              {terms.length ? (
                <Text
                  size={12.5}
                  tone="muted"
                  testID="product-terms"
                  style={{ borderTopWidth: 1, borderTopColor: theme.colors.line2, paddingTop: 8 }}
                >
                  {terms
                    .map((p) =>
                      p.key === "prepared"
                        ? t("terms.prepared", { h: p.h })
                        : p.key === "exchange"
                          ? t("terms.exchange", { n: p.n })
                          : t(`terms.${p.key}`),
                    )
                    .join(" · ")}
                </Text>
              ) : null}
            </View>
          </Card>
          <View style={{ gap: 4 }}>
            {PROMISES.map((k) => (
              <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name="check" size={13} tone="green" />
                <Text size={12.5} tone="textSoft">
                  {t(`promises.${k}`)}
                </Text>
              </View>
            ))}
          </View>

          {product.description ? (
            <View style={{ gap: 6 }}>
              <SectionLabel>{t("description")}</SectionLabel>
              <Text size={14.5} lineHeight={23}>
                {product.description}
              </Text>
            </View>
          ) : null}
          {product.hashtags.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
              {product.hashtags.map((h) => (
                <Pressable
                  key={h}
                  accessibilityRole="button"
                  // 36 px as drawn, 44 px to the finger
                  hitSlop={{ top: 4, bottom: 4 }}
                  onPress={() => router.push(`${ROUTES.market}?q=${encodeURIComponent(h)}` as Href)}
                  style={({ pressed }) => ({
                    height: 36,
                    justifyContent: "center",
                    paddingHorizontal: 10,
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    borderRadius: theme.radii.xs,
                    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  })}
                >
                  <Text face="mono" size={12.5} weight={700}>
                    #{h}
                  </Text>
                </Pressable>
              ))}
              <Text size={11.5} tone="muted">
                {t("hashtagHint")}
              </Text>
            </View>
          ) : null}
          {sheet.length > 0 ? (
            <View style={{ gap: 0 }}>
              {sheet.map((f, i) => (
                <View
                  key={i}
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    gap: 12,
                    paddingVertical: 7,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.line2,
                  }}
                >
                  <Text size={13} tone="muted" style={{ flexShrink: 1 }}>
                    {f.label}
                  </Text>
                  <Text size={13} weight={700} style={{ flexShrink: 1 }}>
                    {f.value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <SizeGuide product={product} chosen={chosen} />

          <View
            onLayout={(e) => {
              threadY.current = bodyY.current + e.nativeEvent.layout.y;
              if (focus === "thread" && !focused.current) {
                focused.current = true;
                setTimeout(scrollToThread, 60);
              }
            }}
          >
            <Thread
              key={`${product.id}:${round}`}
              productId={product.id}
              signedIn={signedIn}
              isOwner={product.viewer.is_owner}
              publicQuestions={product.public_questions !== false}
            />
          </View>

          {product.others.length > 0 ? (
            <View style={{ gap: 8 }}>
              <SectionLabel>{t("others", { store: store.name })}</SectionLabel>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                {product.others.map((o) => (
                  <Pressable
                    key={o.id}
                    accessibilityRole="button"
                    accessibilityLabel={o.name}
                    onPress={() => router.push(productHref(o.id) as Href)}
                    style={{
                      width: 128,
                      overflow: "hidden",
                      borderWidth: 1,
                      borderColor: theme.colors.line,
                      borderRadius: theme.radii.md,
                      backgroundColor: theme.colors.panel,
                    }}
                  >
                    <ProductPhoto
                      url={o.photos[0]?.thumb_url ?? o.photos[0]?.url}
                      seed={o.id + 0}
                      category={o.category_code}
                      style={{ height: 96 }}
                    />
                    <Text
                      size={12}
                      weight={700}
                      numberOfLines={1}
                      style={{ paddingHorizontal: 8, paddingVertical: 6 }}
                    >
                      {o.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
          {product.published_at ? (
            <Text size={11.5} tone="muted">
              {t("published", {
                date: format.dateTime(new Date(product.published_at), {
                  day: "numeric",
                  month: "short",
                }),
              })}
            </Text>
          ) : null}
        </View>
      </ScrollView>

      <GovernorateSheet
        open={open === "gov"}
        onClose={() => setOpen(null)}
        governorates={governorates}
        value={gov}
        govName={govName}
        onPick={(code) => void pick(code)}
      />
      {shareSheet}
      <ReportSheet
        open={open === "report"}
        title={t("report")}
        targetType="product"
        targetId={product.id}
        onClose={() => setOpen(null)}
        onDone={() => setReported(true)}
      />
      {signedIn ? (
        <BasketSheet
          open={open === "basket"}
          onClose={() => setOpen(null)}
          governorate={gov || null}
          labels={labels}
          onChange={basketCount.setCount}
          onOpenProduct={(pid) => {
            if (pid !== product.id) router.push(productHref(pid) as Href);
          }}
        />
      ) : null}
    </Screen>
  );
}
