import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import {
  Button,
  Card,
  Divider,
  EmptyState,
  goBack,
  Header,
  Icon,
  Screen,
  Skeleton,
  Text,
  useToast,
} from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { checkoutHref, ROUTES } from "@/lib/routes";
import { getItem, setItem } from "@/lib/storage";
import { useTheme } from "@/theme";

import { getBasket, removeLine, type Basket } from "../checkout/api";
import { GOV_KEY } from "../data";
import { groupBlocked, storeOff } from "../logic";
import { nameIn, useRefs } from "../refs";
import { GovSheet } from "./GovSheet";
import { SelectField } from "./parts";

/**
 * The basket (decision "The basket, and the ordering page in its own tab"; the website's BasketPanel):
 * grouped by store, each store with its total for the delivery person and its own
 * "Commander chez <boutique>" (one store = one order). On the phone it is `/checkout` without a store;
 * a store's button opens its ordering steps (`/checkout?store=<profile id>`).
 */
export function BasketView() {
  const t = useTranslations("market.basket");
  const tm = useTranslations("market");
  const tc = useTranslations("checkout");
  const tActions = useTranslations("common.actions");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const theme = useTheme();
  const refs = useRefs();
  const toast = useToast();
  const [gov, setGov] = useState<string | null>(() => getItem(GOV_KEY) || null);
  const [basket, setBasket] = useState<Basket | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [govOpen, setGovOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBasket(await getBasket(gov));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [gov]);

  // Back from the ordering steps (an order placed empties its lines): read the basket again.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const axisName = (code: string) => nameIn(refs?.axes.get(code), locale, code);
  const valueName = (axis: string, code: string) =>
    nameIn(refs?.values.get(`${axis}:${code}`), locale, code);
  const govName = gov ? nameIn(refs?.govs.find((g) => g.code === gov)?.name, locale, gov) : null;

  return (
    <Screen
      testID="basket-panel"
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      refreshing={refreshing}
    >
      <Header
        titleSize={24}
        title={t("title")}
        backLabel={tc("backToMarket")}
        back={() => goBack(ROUTES.market)}
        end={
          <Text face="mono" size={13} tone="muted">
            {basket?.count ?? 0}
          </Text>
        }
      />
      <SelectField
        label={tm("deliveredTo")}
        value={govName}
        placeholder={tm("pickGov")}
        onPress={() => setGovOpen(true)}
        testID="basket-gov"
      />

      {failed && !basket ? (
        <EmptyState
          icon="alert"
          title={tc("failed")}
          action={
            <Button
              style={{ alignSelf: "center" }}
              label={tActions("retry")}
              variant="outline"
              onPress={() => void load()}
            />
          }
        />
      ) : !basket ? (
        <View style={{ gap: 12 }}>
          <Skeleton height={150} />
          <Skeleton height={150} />
        </View>
      ) : basket.groups.length === 0 ? (
        <View testID="basket-empty">
          <EmptyState
            icon="bag"
            title={t("empty")}
            action={
              <Button
                style={{ alignSelf: "center" }}
                label={tc("backToMarket")}
                variant="outline"
                onPress={() => router.push(ROUTES.market as Href)}
              />
            }
          />
        </View>
      ) : (
        <>
          {basket.groups.map((g, gi) => (
            <Card key={g.store.profile_id} padded={false} testID="basket-group">
              <View style={{ padding: 14, paddingBottom: 6 }}>
                <Text face="display" weight={700} size={16}>
                  {g.store.name}
                </Text>
              </View>
              {g.lines.map((l, li) => (
                <View key={l.id}>
                  {li > 0 ? <Divider inset={14} /> : null}
                  <View
                    style={{
                      flexDirection: "row",
                      gap: 12,
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                    }}
                  >
                    <ProductPhoto
                      url={l.product.photo?.thumb_url}
                      seed={l.product.id}
                      category={l.product.category_code}
                      size={52}
                      dim={!l.product.available}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text weight={700} size={14} numberOfLines={2}>
                        {l.product.name}
                      </Text>
                      {!l.product.available ? (
                        <Text size={12.5} weight={700} tone="muted" testID="basket-gone">
                          {t("gone")}
                        </Text>
                      ) : null}
                      <Text size={12.5} tone={l.missing_options.length ? "warnText" : "muted"}>
                        {l.missing_options.length
                          ? t("toChoose", { list: l.missing_options.map(axisName).join(", ") })
                          : Object.entries(l.options ?? {})
                              .map(([a, v]) => valueName(a, String(v)))
                              .join(", ")}
                        {" · "}× {l.quantity}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text face="mono" size={13} weight={600}>
                        {formatDinars(l.line_total, locale)}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${t("remove")} · ${l.product.name}`}
                        disabled={busy === l.id}
                        hitSlop={8}
                        onPress={async () => {
                          setBusy(l.id);
                          try {
                            await removeLine(l.id);
                          } catch {
                            toast.show(tc("failed"), "error");
                          }
                          await load();
                          setBusy(null);
                        }}
                        style={{ minHeight: 32, justifyContent: "center" }}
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
                </View>
              ))}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  marginHorizontal: 14,
                  paddingVertical: 10,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.line2,
                }}
              >
                <Text size={12.5} tone="muted" style={{ flex: 1 }}>
                  {g.delivery
                    ? g.delivery.delivered
                      ? t("toCourier")
                      : t("notDelivered")
                    : t("pickGov")}
                </Text>
                <PriceTag
                  amount={formatDinars(g.delivery?.total ?? g.subtotal, locale)}
                  unit={t("dt")}
                  size="sm"
                />
              </View>
              {g.blocked === "first_order_pending" ? (
                <Text size={12.5} tone="warnText" style={{ marginHorizontal: 14 }}>
                  {t("firstOrder")}
                </Text>
              ) : storeOff(g) ? (
                <Text
                  size={12.5}
                  tone="warnText"
                  style={{ marginHorizontal: 14 }}
                  testID="basket-store-off"
                >
                  {errors(g.blocked as "store_paused")}
                </Text>
              ) : null}
              <View style={{ padding: 14, paddingTop: 10 }}>
                <Button
                  testID="basket-order"
                  block
                  size="lg"
                  variant={gi === 0 ? "primary" : "secondary"}
                  iconEnd="arrowRight"
                  label={t("orderAt", { store: g.store.name })}
                  disabled={groupBlocked(g)}
                  onPress={() => router.push(checkoutHref(g.store.profile_id) as Href)}
                />
              </View>
            </Card>
          ))}
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <Icon name="info" size={14} tone="faint" />
            <Text size={12.5} tone="muted" style={{ flex: 1 }}>
              {t("note")}
            </Text>
          </View>
        </>
      )}

      <GovSheet
        open={govOpen}
        onClose={() => setGovOpen(false)}
        value={gov}
        onPick={(code) => {
          setGov(code);
          setItem(GOV_KEY, code);
        }}
      />
    </Screen>
  );
}
