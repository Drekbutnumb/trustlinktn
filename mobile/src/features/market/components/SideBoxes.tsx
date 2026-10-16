/**
 * The website's right column boxes of the Marché (SideBoxes.tsx), at the end of the phone's list:
 * "Votre commande" (the latest order on its way as four steps: passée, confirmée, remise au
 * livreur, chez vous) and, for a verified store, its own small "À vous" (`GET /me/todo`, orders and
 * store items only) with the way to its dashboard. Nothing shows when there is nothing to show.
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Card, Divider, Icon, Kicker, Text } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { dashboardHref, orderHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { getOpenOrder, getTodo, type OpenOrder, type Todo } from "../api";
import { TODO_SHOWN } from "../data";
import { storeTodoOf } from "../logic";
import { JOURNEY, journeyDone } from "../web/rules";

/** A text link of a box ("Suivre la commande", "Mes commandes ›"). */
function BoxLink({ label, href, muted = false }: { label: string; href: string; muted?: boolean }) {
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={{ top: 12, bottom: 12 }}
      onPress={() => router.push(href as Href)}
    >
      <Text size={13} weight={700} tone={muted ? "muted" : "text"}>
        {label}
      </Text>
    </Pressable>
  );
}

export function OrderBox({ round }: { round: number }) {
  const t = useTranslations("market.order");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const [order, setOrder] = useState<OpenOrder | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getOpenOrder(c.signal).then(setOrder, () => undefined);
    return () => c.abort();
  }, [round]);
  if (!order) return null;
  const done = journeyDone(order.status, order.delivered);
  const day = order.expected_on
    ? format.dateTime(new Date(`${order.expected_on.slice(0, 10)}T12:00:00`), { weekday: "long" })
    : null;
  return (
    <Card testID="market-order">
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Kicker tone="redText" header>
            {t("k")}
          </Kicker>
          <View style={{ flex: 1 }} />
          <Text face="mono" size={11} tone="muted">
            #{order.reference}
          </Text>
        </View>
        <View style={{ gap: 2 }}>
          <Text face="display" size={17} weight={700}>
            {done >= JOURNEY.length ? t("arrived") : day ? t("arrives", { day }) : t("onTheWay")}
          </Text>
          <Text size={12.5} tone="muted" numberOfLines={1}>
            {t("line", {
              product: order.lines_summary.first_name ?? order.items[0]?.name ?? "",
              store: order.store.name,
              total: formatDinars(order.total, locale),
            })}
          </Text>
        </View>
        <View
          accessible
          accessibilityLabel={t("journeyAria", { done, total: JOURNEY.length })}
          style={{ flexDirection: "row" }}
        >
          {JOURNEY.map((step, i) => {
            const passed = i < done;
            const current = i === done - 1 && done < JOURNEY.length;
            return (
              <View key={step} style={{ flex: 1, alignItems: "center", gap: 6 }}>
                {i > 0 ? (
                  <View
                    style={{
                      position: "absolute",
                      top: 11,
                      end: "50%",
                      width: "100%",
                      height: 2,
                      borderRadius: 1,
                      backgroundColor: passed ? theme.colors.text : theme.colors.line,
                    }}
                  />
                ) : null}
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: 1,
                    borderColor: current
                      ? theme.colors.red
                      : passed
                        ? theme.colors.text
                        : theme.colors.lineHi,
                    backgroundColor: passed && !current ? theme.colors.text : theme.colors.panel,
                  }}
                >
                  {(passed && !current) || done === JOURNEY.length ? (
                    <Icon name="check" size={11} tone="bg" />
                  ) : (
                    <Text size={11} weight={700} tone={current ? "redText" : "muted"}>
                      {i + 1}
                    </Text>
                  )}
                </View>
                <Text size={10.5} align="center" tone={passed ? "text" : "muted"} lineHeight={13}>
                  {t(`steps.${step}`)}
                </Text>
              </View>
            );
          })}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <BoxLink label={t("follow")} href={orderHref(order.id)} />
          <View style={{ flex: 1 }} />
          <BoxLink label={`${t("all")} ›`} href={ROUTES.orders} muted />
        </View>
      </View>
    </Card>
  );
}

export function StoreTodoBox({ round }: { round: number }) {
  const t = useTranslations("market.todo");
  const theme = useTheme();
  const [todo, setTodo] = useState<Todo | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getTodo(c.signal).then(setTodo, () => undefined);
    return () => c.abort();
  }, [round]);
  if (!todo) return null;
  const items = storeTodoOf(todo.items);
  return (
    <View
      testID="market-todo"
      style={{
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderStartWidth: 3,
        borderStartColor: theme.colors.red,
        borderRadius: theme.radii.lg,
        backgroundColor: theme.colors.panel,
        paddingHorizontal: 14,
        paddingTop: 12,
        paddingBottom: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 24 }}>
        <Kicker tone="redText" header>
          {t("k", { n: items.length })}
        </Kicker>
        <View style={{ flex: 1 }} />
        <BoxLink label={t("dashboard")} href={dashboardHref("today")} />
      </View>
      {items.length === 0 ? (
        <Text size={12.5} tone="muted" style={{ paddingVertical: 8 }}>
          {t("empty")}
        </Text>
      ) : (
        items.slice(0, TODO_SHOWN).map((x, i) => (
          <View key={`${x.kind}-${x.order_id ?? x.rating_id ?? i}`}>
            {i > 0 ? <Divider /> : null}
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push(x.href as Href)}
              style={({ pressed }) => ({
                minHeight: 48,
                justifyContent: "center",
                paddingVertical: 6,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text size={13} weight={700}>
                {t(`kinds.${x.kind}`, { n: x.count ?? 1 })}
              </Text>
              {x.order_reference ? (
                <Text face="mono" size={11} tone="muted">
                  #{x.order_reference}
                </Text>
              ) : null}
            </Pressable>
          </View>
        ))
      )}
    </View>
  );
}
