import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Card, Icon, OutlineChip, Pill, Text, tick } from "@/components/ui";
import { useMe } from "@/lib/api";
import { disputeHref, ROUTES } from "@/lib/routes";
import { useAppLocale, useFormatter, useNow, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { clockOf, infoLead, TODO_CATEGORIES, todoHref, type TodoCategory } from "../data";
import { getTodo, type TodoItem } from "../web/api";
import { Dot, Ring, useLoad } from "./parts";

/**
 * "À vous" (drawing "À vous, version 2"): closed, one card with the most urgent thing, its clock
 * (a ring and a bar that empty with the time left) and a dot per other thing; open, the urgent
 * thing with what it answers to, the other things one per row with their action, and "pour info".
 * Signed-in readers only; nothing pending shows nothing.
 */
export function AVous({ refreshKey }: { refreshKey: number }) {
  const t = useTranslations("home.avous");
  const format = useFormatter();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const { isSignedIn, me } = useMe();
  const todo = useLoad(getTodo, isSignedIn, refreshKey);
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState<TodoCategory>("all");
  // the clock moves while the page is open (one tick a minute)
  const now = useNow({ updateInterval: 60_000 }).getTime();

  if (!todo || (todo.items.length === 0 && todo.info.length === 0)) return null;
  const [urgent, ...rest] = todo.items;
  const until = (iso: string) =>
    format.dateTime(new Date(iso), {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  const untilShort = (iso: string) =>
    format.dateTime(new Date(iso), { weekday: "short", hour: "2-digit", minute: "2-digit" });
  const clock = urgent ? clockOf(urgent, now) : null;
  const store = me?.verified_store ?? false;
  const shown = rest.filter((r) => cat === "all" || r.category === cat);
  const go = (href: string) => router.push(href as Href);

  return (
    <Card accent="red" padded={false} testID="avous">
      {urgent ? (
        <View style={{ padding: 14, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            {clock ? <Ring rest={clock.rest} label={t("days", { d: clock.d })} /> : null}
            <Pressable
              accessibilityRole="link"
              onPress={() => go(todoHref(urgent))}
              style={{ flex: 1, minWidth: 0, gap: 2 }}
            >
              <Text
                face="mono"
                weight={600}
                size={11}
                tone="redText"
                style={{ letterSpacing: 1.4 }}
              >
                {t("k", { n: todo.counts.all })}
              </Text>
              <Text weight={700} size={15} numberOfLines={2}>
                <ItemTitle item={urgent} short />
                {urgent.deadline ? (
                  <Text weight={400} size={15} tone="muted">
                    {" "}
                    · {t("before", { when: untilShort(urgent.deadline) })}
                  </Text>
                ) : null}
              </Text>
            </Pressable>
            <Pressable
              testID="avous-toggle"
              accessibilityRole="button"
              aria-expanded={open}
              accessibilityLabel={open ? t("close") : t("open")}
              onPress={() => {
                tick();
                setOpen((o) => !o);
              }}
              hitSlop={6}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: theme.radii.md,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                transform: [{ rotate: open ? "0deg" : rtl ? "90deg" : "-90deg" }],
              })}
            >
              <Icon name="chevronDown" size={18} tone="muted" strokeWidth={2.4} />
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {rest.length > 0 ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {rest.slice(0, 4).map((_, i) => (
                  <Dot key={i} tone="red" />
                ))}
                <Text size={12.5} weight={700}>
                  {t("more", { n: rest.length })}
                </Text>
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            <Button
              testID="avous-cta"
              label={t(`cta.${urgent.kind}`)}
              iconEnd="arrowRight"
              variant="outline"
              onPress={() => go(todoHref(urgent))}
            />
          </View>
        </View>
      ) : null}

      {open || !urgent ? (
        <View
          style={{
            borderTopWidth: urgent ? 1 : 0,
            borderTopColor: theme.colors.line2,
            paddingHorizontal: 14,
            paddingTop: 12,
            paddingBottom: 14,
            gap: 12,
          }}
        >
          {urgent ? (
            <>
              {store ? (
                <View
                  accessibilityLabel={t("catsAria")}
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                >
                  {TODO_CATEGORIES.map((c) => (
                    <Pill
                      size="sm"
                      key={c}
                      label={t(`cats.${c}`)}
                      count={todo.counts[c]}
                      on={cat === c}
                      onPress={() => setCat(c)}
                    />
                  ))}
                </View>
              ) : null}
              <View
                style={{
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radii.lg,
                  padding: 12,
                  gap: 6,
                }}
              >
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}
                >
                  <Text weight={700} size={15} style={{ flexShrink: 1 }}>
                    <ItemTitle item={urgent} />
                  </Text>
                  <OutlineChip label={t(`cats.${urgent.category}`)} />
                </View>
                {urgent.title ? (
                  <Text size={13} tone="muted">
                    « {urgent.title} »
                  </Text>
                ) : null}
                {urgent.deadline ? (
                  <Text size={13} weight={700} tone="redText">
                    {t("before", { when: until(urgent.deadline) })}
                  </Text>
                ) : null}
                {urgent.quote ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => go(todoHref(urgent))}
                    style={({ pressed }) => ({
                      marginTop: 4,
                      gap: 2,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: theme.radii.md,
                      borderWidth: 1,
                      borderColor: pressed ? theme.colors.lineHi : theme.colors.line2,
                      borderStartWidth: 3,
                      borderStartColor:
                        urgent.quote?.side === "claimant"
                          ? theme.colors.buyer
                          : theme.colors.seller,
                    })}
                  >
                    <Text size={12.5}>
                      <Text size={12.5} weight={700}>
                        {urgent.quote.side === "claimant"
                          ? t("buyer")
                          : (urgent.store?.name ?? t("store"))}
                      </Text>{" "}
                      <Text size={12.5} tone="muted">
                        {t("quoteMeta", {
                          date: format.dateTime(new Date(urgent.quote.at), {
                            day: "2-digit",
                            month: "2-digit",
                          }),
                          proofs: urgent.quote.proofs,
                        })}
                      </Text>
                    </Text>
                    <Text size={13.5} numberOfLines={2}>
                      « {urgent.quote.text} »
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {shown.length > 0 ? (
                <View style={{ gap: 8 }}>
                  {shown.map((r, i) => (
                    <View
                      key={`${r.kind}-${i}`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        paddingStart: 12,
                        paddingEnd: 6,
                        paddingVertical: 8,
                        borderRadius: theme.radii.md,
                        borderWidth: 1,
                        borderColor: theme.colors.line,
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text weight={700} size={14}>
                          <ItemTitle item={r} />
                        </Text>
                        <Text size={12.5} tone="muted" numberOfLines={1}>
                          {r.title ?? (r.order_reference ? `#${r.order_reference}` : "")}
                          {r.deadline ? ` · ${t("before", { when: untilShort(r.deadline) })}` : ""}
                        </Text>
                      </View>
                      <Button
                        label={t(`cta.${r.kind}`)}
                        variant="outline"
                        size="sm"
                        onPress={() => go(todoHref(r))}
                      />
                    </View>
                  ))}
                </View>
              ) : (
                <Text size={13} tone="muted">
                  {t("upToDate")}
                </Text>
              )}
            </>
          ) : null}
          {todo.info.length > 0 ? (
            <View style={{ gap: 4 }}>
              <Text caps tone="faint" size={10.5}>
                {t("infoK")}
              </Text>
              {todo.info.map((inf, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="link"
                  onPress={() => go(inf.claim_id ? disputeHref(inf.claim_id) : ROUTES.orders)}
                  style={{ minHeight: 44, justifyContent: "center" }}
                >
                  <Text size={13}>
                    {infoLead(inf) ? (
                      <Text face="mono" size={11.5} tone="muted">{`${infoLead(inf)} · `}</Text>
                    ) : null}
                    {t(`info.${inf.kind}`, {
                      reference: inf.order_reference ?? "",
                      state: inf.public_state ?? "verified",
                    })}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {clock ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            start: 0,
            bottom: 0,
            height: 3,
            width: `${Math.round(clock.rest * 100)}%`,
            backgroundColor: theme.colors.red,
          }}
        />
      ) : null}
    </Card>
  );
}

/** A to-do's words: who or what, from its kind and facts (the store answers the buyer's claim). */
function ItemTitle({ item, short = false }: { item: TodoItem; short?: boolean }) {
  const t = useTranslations("home.avous.title");
  const values = {
    who: item.quote?.side === "claimant" ? "buyer" : "store",
    store: item.store?.name ?? "",
    n: item.count ?? 0,
    reference: item.order_reference ?? "",
  };
  const key =
    item.kind === "dispute_turn" && values.who === "buyer" ? "dispute_turn_buyer" : item.kind;
  return <>{short ? t(`short.${key}`, values) : t(`long.${key}`, values)}</>;
}
