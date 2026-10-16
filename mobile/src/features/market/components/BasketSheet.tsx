/**
 * The basket (the website's BasketPanel, decision "The basket, and the ordering page in its own
 * tab"): grouped by store, each store with its name (its page), its tick and level, its total for
 * the delivery person and its own "Commander chez <boutique>" (one store = one order). Each line:
 * "−" / "+", "Ouvrir le produit", "Retirer". Only the first store's button is filled red. On the
 * phone the ordering page opens as the next screen.
 */
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Sheet, Skeleton, Text, tick } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { checkoutHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { getBasket, getProducts, removeBasketLine, setBasketQuantity, type Basket } from "../api";
import { QUANTITY_MAX } from "../data";
import type { Labels } from "../web/components/labels";
import { usePriceTag } from "./parts";
import { LevelDot, StoreName, VerifiedTick } from "./StoreLine";

const OFF = new Set(["first_order_pending", "store_paused", "store_closed"]);

/** "−" or "+" of a line. */
function Step({
  sign,
  label,
  disabled,
  onPress,
  testID,
}: {
  sign: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        tick();
        onPress();
      }}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: theme.radii.sm,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Text face="mono" size={16} weight={700}>
        {sign}
      </Text>
    </Pressable>
  );
}

export function BasketSheet({
  open,
  onClose,
  governorate,
  labels,
  onChange,
  onOpenProduct,
}: {
  open: boolean;
  onClose: () => void;
  governorate: string | null;
  labels: Labels;
  /** The basket's count changed (the badge). */
  onChange: (count: number) => void;
  /** "Ouvrir le produit" (the sheet closes first). */
  onOpenProduct: (id: string) => void;
}) {
  const t = useTranslations("market.basket");
  const price = usePriceTag();
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const theme = useTheme();
  const [basket, setBasket] = useState<Basket | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // each store's level (the basket names the store; its first card carries the evidence tier)
  const [tiers, setTiers] = useState<Record<string, string>>({});
  const storeIds = (basket?.groups ?? []).map((g) => g.store.profile_id).join(",");

  const load = useCallback(
    (signal?: AbortSignal) =>
      getBasket(governorate, signal).then(
        (b) => {
          setBasket(b);
          onChange(b.count);
        },
        () => undefined,
      ),
    [governorate, onChange],
  );

  useEffect(() => {
    if (!open) return;
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [open, load]);

  useEffect(() => {
    if (!storeIds) return;
    const c = new AbortController();
    Promise.all(
      storeIds.split(",").map((store) =>
        getProducts({ store, limit: 1 }, c.signal).then(
          (page) => [store, page.items[0]?.store.tier ?? ""] as const,
          () => [store, ""] as const,
        ),
      ),
    ).then(
      (pairs) => setTiers(Object.fromEntries(pairs)),
      () => undefined,
    );
    return () => c.abort();
  }, [storeIds]);

  const change = async (lineId: string, run: () => Promise<unknown>) => {
    setBusy(lineId);
    setFailed(null);
    try {
      await run();
    } catch (e) {
      setFailed(e instanceof ApiError ? e.code : "error");
    }
    await load();
    setBusy(null);
  };

  const title = basket ? `${t("title")} · ${basket.count}` : t("title");

  return (
    <Sheet
      open={open}
      onClose={() => {
        setFailed(null);
        onClose();
      }}
      title={title}
      testID="basket-panel"
    >
      {failed ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {errors.has(failed as never) ? errors(failed as never) : t("failed")}
        </Text>
      ) : null}
      {!basket ? (
        <View style={{ gap: 10 }}>
          <Skeleton height={72} />
          <Skeleton height={72} />
        </View>
      ) : basket.groups.length === 0 ? (
        <Text tone="muted" size={14} testID="basket-empty">
          {t("empty")}
        </Text>
      ) : (
        <>
          {basket.groups.map((g, gi) => {
            const blocked = g.blocked && OFF.has(g.blocked) ? g.blocked : null;
            return (
              <View
                key={g.store.profile_id}
                testID="basket-group"
                style={{
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radii.lg,
                  backgroundColor: theme.colors.panel,
                  padding: 12,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <StoreName store={g.store} size={15} onNavigate={onClose} />
                  {g.store.verification_kind ? (
                    <VerifiedTick kind={g.store.verification_kind} />
                  ) : null}
                  <LevelDot tier={tiers[g.store.profile_id]} />
                </View>
                {g.lines.map((l) => (
                  <View key={l.id} style={{ flexDirection: "row", gap: 10 }}>
                    <ProductPhoto
                      url={l.product.photo?.thumb_url}
                      seed={l.product.id}
                      category={l.product.category_code}
                      style={{ width: 52, height: 52, borderRadius: theme.radii.md }}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text weight={700} size={13.5} numberOfLines={2}>
                        {l.product.name}
                      </Text>
                      {!l.product.available ? (
                        <Text size={12.5} weight={700} tone="muted" testID="basket-gone">
                          {t("gone")}
                        </Text>
                      ) : null}
                      <Text size={12.5} tone={l.missing_options.length ? "warnText" : "muted"}>
                        {l.missing_options.length
                          ? t("toChoose", {
                              list: l.missing_options.map((a) => labels.axis(a)).join(", "),
                            })
                          : Object.entries(l.options ?? {})
                              .map(([a, v]) => labels.value(a, String(v)))
                              .join(", ")}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <View
                          accessibilityLabel={t("quantity")}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            borderWidth: 1,
                            borderColor: theme.colors.line,
                            borderRadius: theme.radii.md,
                            opacity: busy === l.id ? 0.5 : 1,
                          }}
                        >
                          <Step
                            testID="basket-less"
                            sign="−"
                            label={t("less")}
                            disabled={l.quantity <= 1 || busy === l.id}
                            onPress={() =>
                              void change(l.id, () => setBasketQuantity(l.id, l.quantity - 1))
                            }
                          />
                          <Text
                            face="mono"
                            size={13}
                            weight={700}
                            align="center"
                            style={{ minWidth: 22 }}
                            accessibilityLiveRegion="polite"
                          >
                            {l.quantity}
                          </Text>
                          <Step
                            testID="basket-more"
                            sign="+"
                            label={t("more")}
                            disabled={l.quantity >= QUANTITY_MAX || busy === l.id}
                            onPress={() =>
                              void change(l.id, () => setBasketQuantity(l.id, l.quantity + 1))
                            }
                          />
                        </View>
                        {l.product.available ? (
                          <Pressable
                            accessibilityRole="button"
                            hitSlop={{ top: 12, bottom: 12 }}
                            onPress={() => {
                              onClose();
                              onOpenProduct(l.product.id);
                            }}
                          >
                            <Text
                              size={12.5}
                              weight={700}
                              style={{ textDecorationLine: "underline" }}
                            >
                              {t("open")}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text face="mono" size={13}>
                        {formatDinars(l.line_total, locale)}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        testID="basket-remove"
                        disabled={busy === l.id}
                        hitSlop={10}
                        onPress={() => void change(l.id, () => removeBasketLine(l.id))}
                        style={{
                          minHeight: 32,
                          justifyContent: "center",
                          opacity: busy === l.id ? 0.5 : 1,
                        }}
                      >
                        <Text
                          size={12.5}
                          weight={700}
                          tone="muted"
                          style={{ textDecorationLine: "underline" }}
                        >
                          {t("remove")}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    borderTopWidth: 1,
                    borderTopColor: theme.colors.line2,
                    paddingTop: 8,
                  }}
                >
                  <Text size={12.5} tone="muted" style={{ flex: 1 }}>
                    {g.delivery
                      ? g.delivery.delivered
                        ? t("toCourier")
                        : t("notDelivered")
                      : t("pickGov")}
                  </Text>
                  <PriceTag {...price(g.delivery?.total ?? g.subtotal)} size="sm" />
                </View>
                {blocked === "first_order_pending" ? (
                  <Text size={12.5} tone="warnText">
                    {t("firstOrder")}
                  </Text>
                ) : blocked ? (
                  <Text size={12.5} tone="warnText" testID="basket-store-off">
                    {errors(blocked as "store_paused")}
                  </Text>
                ) : null}
                <Button
                  testID="basket-order"
                  block
                  size="lg"
                  variant={gi === 0 ? "primary" : "secondary"}
                  disabled={!!blocked}
                  label={t("orderAt", { store: g.store.name })}
                  onPress={() => {
                    onClose();
                    router.push(checkoutHref(g.store.profile_id) as Href);
                  }}
                />
              </View>
            );
          })}
          <Text size={12.5} tone="muted">
            {t("note")}
          </Text>
        </>
      )}
    </Sheet>
  );
}
