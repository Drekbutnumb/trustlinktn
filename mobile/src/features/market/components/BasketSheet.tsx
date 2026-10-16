/**
 * The basket (the website's BasketPanel, decision "The basket, and the ordering page in its own
 * tab"): grouped by store, each store with its total for the delivery person and its own
 * "Commander chez <boutique>" (one store = one order). Only the first store's button is filled red.
 * On the phone the ordering page opens as the next screen.
 */
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Sheet, Skeleton, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { checkoutHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { getBasket, removeBasketLine, type Basket } from "../api";
import type { Labels } from "../web/components/labels";
import { usePriceTag } from "./parts";

const OFF = new Set(["first_order_pending", "store_paused", "store_closed"]);

export function BasketSheet({
  open,
  onClose,
  governorate,
  labels,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  governorate: string | null;
  labels: Labels;
  /** The basket's count changed (the badge). */
  onChange: (count: number) => void;
}) {
  const t = useTranslations("market.basket");
  const price = usePriceTag();
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const theme = useTheme();
  const [basket, setBasket] = useState<Basket | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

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

  const title = basket ? `${t("title")} · ${basket.count}` : t("title");

  return (
    <Sheet open={open} onClose={onClose} title={title} testID="basket-panel">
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
                <Text weight={700} size={15}>
                  {g.store.name}
                </Text>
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
                        {" · "}× {l.quantity}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text face="mono" size={13}>
                        {formatDinars(l.line_total, locale)}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        testID="basket-remove"
                        disabled={removing === l.id}
                        hitSlop={10}
                        onPress={async () => {
                          setRemoving(l.id);
                          await removeBasketLine(l.id).catch(() => undefined);
                          await load();
                          setRemoving(null);
                        }}
                        style={{
                          minHeight: 32,
                          justifyContent: "center",
                          opacity: removing === l.id ? 0.5 : 1,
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
