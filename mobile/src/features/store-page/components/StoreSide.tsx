import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { PriceTag } from "@/components/brand";
import { Button, Icon, OutlineChip, Sheet, Text } from "@/components/ui";
import { groupGovernorates } from "@/lib/governorates";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { disputeHref, orderHref, ROUTES } from "@/lib/routes";
import { getItem, setItem } from "@/lib/storage";
import { useTheme } from "@/theme";

import { daySlots, list, num, obj, str, telLink, todayKey, type Any } from "../logic";
import { storeReference } from "../store/api";
import { DAYS } from "../store/data";
import { label } from "../store/rules";
import { Box } from "./bits";
import { FaqRow } from "./tabs/parts";

/** The reader's governorate for delivery fees, per phone (the website's localStorage key). */
const GOV_KEY = "tl_market_gov";

/**
 * The side cards (drawing store-desktop), stacked under the tab on the phone: "Vous et cette
 * boutique" (your own orders and disputes with it: you only), the delivery to your governorate,
 * the business number, the shop with its hours and Maps, what people ask most, returns, when it
 * was last active.
 */
export function StoreSide({ page, onInfos }: { page: Any; onInfos: () => void }) {
  const t = useTranslations("store.side");
  const tGov = useTranslations("store.side.delivery");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const [now] = useState(() => Date.now());
  const you = obj(obj(page.viewer).you_and_store);
  const zones = list(obj(page.delivery).governorates);
  const [govNames, setGovNames] = useState<Record<string, unknown>>({});
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    storeReference(c.signal).then(
      (r) =>
        setGovNames(
          Object.fromEntries(list(obj(r).governorates).map((g) => [str(g.code), g.name])),
        ),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  const [gov, setGov] = useState<string>(() => getItem(GOV_KEY) ?? str(zones[0]?.code));
  const zone = zones.find((z) => str(z.code) === gov) ?? null;
  const govName = (code: string) => label(govNames[code], locale) || code;
  const groups = useMemo(
    () => groupGovernorates(zones.map((z) => ({ code: str(z.code) }))),
    [zones],
  );
  const shop = obj(page.shop);
  const days = obj(obj(shop.hours).days);
  const [day, setDay] = useState(() => todayKey());
  const faq = list(page.faq);
  const returns = obj(page.returns);
  const orders = list(obj(you.orders).items);
  const disputes = list(obj(you.disputes).items);
  const businessPhone = str(page.business_phone);

  const row = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    minHeight: 44,
  };

  return (
    <View style={{ gap: 12 }} testID="store-side">
      {orders.length || disputes.length ? (
        <Box
          label={t("you.k")}
          extra={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon name="eyeOff" size={11} tone="muted" />
              <Text size={11} tone="muted">
                {t("you.onlyYou")}
              </Text>
            </View>
          }
        >
          <Text face="display" weight={700} size={16}>
            {t("you.count", { n: num(obj(you.orders).count) || orders.length })}
          </Text>
          <View>
            {orders.slice(0, 3).map((o, i) => (
              <Pressable
                key={str(o.id)}
                accessibilityRole="link"
                onPress={() => router.push(orderHref(str(o.id)) as Href)}
                style={[row, i ? { borderTopWidth: 1, borderTopColor: theme.colors.line2 } : null]}
              >
                <Text size={13.5} weight={700} numberOfLines={1} style={{ flex: 1 }}>
                  {str(o.reference)}
                </Text>
                <OutlineChip
                  size="sm"
                  tone="text"
                  label={str(obj(o.status_name)[locale]) || str(o.status)}
                />
              </Pressable>
            ))}
            {disputes.slice(0, 2).map((d) => (
              <Pressable
                key={str(d.id)}
                accessibilityRole="link"
                onPress={() => router.push(disputeHref(str(d.id)) as Href)}
                style={[row, { borderTopWidth: 1, borderTopColor: theme.colors.line2 }]}
              >
                <Text size={13.5} weight={700} numberOfLines={1} style={{ flex: 1 }}>
                  {str(d.title)}
                </Text>
                <OutlineChip size="sm" label={t("you.dispute")} tone="warnText" border="warnText" />
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push(ROUTES.orders as Href)}
            hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
          >
            <Text size={13} weight={700}>
              {t("you.all")} ›
            </Text>
          </Pressable>
        </Box>
      ) : null}

      {zones.length ? (
        <Box label={t("delivery.k")}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tGov("gov")}
              onPress={() => setPicking(true)}
              style={({ pressed }) => ({
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                height: 44,
                paddingHorizontal: 12,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: theme.colors.line,
                backgroundColor: pressed ? theme.colors.panel2 : theme.colors.input,
              })}
            >
              <Icon name="mapPin" size={14} tone="muted" />
              <Text size={14} weight={700} numberOfLines={1} style={{ flex: 1 }}>
                {gov ? govName(gov) : tGov("gov")}
              </Text>
              <Icon name="chevronDown" size={14} tone="muted" />
            </Pressable>
            {zone ? (
              <PriceTag
                amount={formatDinars(zone.fee as string | number, locale)}
                unit={t("dt")}
                size="sm"
              />
            ) : null}
          </View>
          {zone ? (
            <Text size={12.5} tone="muted">
              {tGov("delay", { n: num(zone.delay_days) })} {tGov("payCourier")}
            </Text>
          ) : (
            <Text size={12.5} tone="warnText">
              {tGov("notServed")}
            </Text>
          )}
          <Sheet open={picking} onClose={() => setPicking(false)} title={tGov("gov")}>
            <View>
              {groups
                .flatMap((g) => g.rows)
                .map((z) => (
                  <Pressable
                    key={z.code}
                    accessibilityRole="radio"
                    aria-checked={gov === z.code}
                    onPress={() => {
                      setGov(z.code);
                      setItem(GOV_KEY, z.code); // per-phone convenience only
                      setPicking(false);
                    }}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      minHeight: 48,
                      borderBottomWidth: 1,
                      borderBottomColor: theme.colors.line2,
                      backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                    })}
                  >
                    <Text size={15} weight={gov === z.code ? 700 : 500} style={{ flex: 1 }}>
                      {govName(z.code)}
                    </Text>
                    {gov === z.code ? <Icon name="check" size={16} tone="green" /> : null}
                  </Pressable>
                ))}
            </View>
          </Sheet>
        </Box>
      ) : null}

      {businessPhone ? (
        // shown only when the store chose "sans clic": its business number, never a person's
        <Box label={t("number.k")}>
          <Pressable
            testID="store-business-phone"
            accessibilityRole="link"
            onPress={() => void Linking.openURL(telLink(businessPhone))}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
          >
            <Icon name="phone" size={15} />
            <Text face="mono" size={16} weight={700} style={{ writingDirection: "ltr" }}>
              {businessPhone}
            </Text>
          </Pressable>
          <Text size={12} tone="muted">
            {t("number.sub")}
          </Text>
        </Box>
      ) : null}

      {str(shop.address) ? (
        <Box
          label={t("shop.k")}
          extra={
            shop.open_now != null ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: shop.open_now ? theme.colors.green : theme.colors.lineHi,
                  }}
                />
                <Text size={11.5} weight={700} tone={shop.open_now ? "green" : "muted"}>
                  {t(shop.open_now ? "shop.open" : "shop.closed")}
                </Text>
              </View>
            ) : null
          }
        >
          <Text size={14} weight={700}>
            {str(shop.address)}
          </Text>
          <View style={{ flexDirection: "row", gap: 5 }} accessibilityLabel={t("shop.hours")}>
            {DAYS.map((d) => {
              const h = daySlots(days, d);
              const on = day === d;
              return (
                <Pressable
                  key={d}
                  accessibilityRole="button"
                  aria-selected={on}
                  accessibilityLabel={`${t(`days.${d}`)} ${h || t("shop.closedDay")}`}
                  // seven days share the width (about 41 px each on a 375 px phone): the slop
                  // reaches into the 5 px gaps without overlapping the next day
                  hitSlop={{ left: 2, right: 2 }}
                  onPress={() => setDay(d)}
                  style={{
                    flex: 1,
                    height: 44,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: theme.radii.sm,
                    borderWidth: on ? 1.5 : 1,
                    borderColor: on
                      ? theme.colors.text
                      : h
                        ? theme.colors.lineHi
                        : theme.colors.line,
                    backgroundColor: on ? theme.colors.panel2 : "transparent",
                  }}
                >
                  <Text face="mono" size={11} weight={700} tone={h ? "text" : "faint"}>
                    {t(`days.${d}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text face="mono" size={12.5} tone={daySlots(days, day) ? "text" : "faint"}>
            {daySlots(days, day) || t("shop.closedDay")}
          </Text>
          {str(shop.maps_url) ? (
            <Button
              variant="outline"
              size="sm"
              icon="mapPin"
              label={t("shop.maps")}
              haptic={false}
              onPress={() => void Linking.openURL(str(shop.maps_url))}
            />
          ) : null}
          <Text size={11} tone="faint">
            {t("shop.declared")}
          </Text>
        </Box>
      ) : null}

      {faq.length ? (
        <Box label={t("faq.k")}>
          <View>
            {faq.slice(0, 3).map((f, i) => (
              <FaqRow key={i} q={str(f.q)} a={str(f.a)} first={i === 0} small />
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={onInfos}
            hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
          >
            <Text size={13} weight={700}>
              {t("faq.all")} ›
            </Text>
          </Pressable>
        </Box>
      ) : null}

      {label(returns.name, locale) ? (
        <Box label={t("returns.k")}>
          <View
            style={{
              alignSelf: "flex-start",
              transform: [{ rotate: "-2deg" }],
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: theme.radii.sm,
              borderWidth: 2,
              borderColor: theme.colors.green,
            }}
          >
            <Text caps weight={700} tone="green">
              {label(returns.name, locale)}
            </Text>
          </View>
          {label(returns.text, locale) ? (
            <Text size={12.5} tone="muted">
              {label(returns.text, locale)}
            </Text>
          ) : null}
        </Box>
      ) : null}

      {obj(page.facts).last_active_at ? (
        <Text size={11.5} tone="faint" style={{ paddingHorizontal: 4 }}>
          {t("lastActive", {
            when: format.relativeTime(new Date(str(obj(page.facts).last_active_at)), now),
          })}
        </Text>
      ) : null}
    </View>
  );
}
