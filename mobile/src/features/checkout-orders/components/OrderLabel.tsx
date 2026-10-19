import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Badge, Button, Card, Icon, OwnWords, Text } from "@/components/ui";
import { ApiError, useCounters } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { orderHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { factChips, likeOf } from "../logic";
import { confirmMine, received, type MyOrderRow } from "../orders/api";
import { dayParts, owes, sentenceOf, type Group } from "../orders/rules";
import { DayStub, RouteDots } from "./parts";

export function FactChip({ chip }: { chip: ReturnType<typeof factChips>[number] }) {
  const t = useTranslations("orders");
  const tApp = useTranslations("app.checkoutOrders.list");
  const locale = useLocale();
  const theme = useTheme();
  const label = chip.key === "cash" ? tApp("cash") : t(`facts.${chip.key}.k`);
  const value =
    chip.value === null
      ? "—"
      : chip.key === "cash"
        ? `${formatDinars(chip.value, locale)} ${t("dt")}`
        : String(chip.value);
  const words = chip.zero ? tApp(`zero.${chip.key}`) : `${label} ${value}`;
  return (
    <View
      testID={`fact-${chip.key}`}
      accessible
      accessibilityLabel={words}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 36,
        paddingHorizontal: 10,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: chip.hot ? theme.colors.accLine : theme.colors.line,
        backgroundColor: chip.hot ? theme.colors.accBg : theme.colors.panel,
      }}
    >
      {chip.zero ? (
        <Text size={12} weight={600} tone="muted" numberOfLines={1}>
          {words}
        </Text>
      ) : (
        <>
          <Text size={12} weight={600} tone="muted" numberOfLines={1}>
            {label}
          </Text>
          <Text face="mono" size={12.5} weight={700} tone={chip.hot ? "redText" : "text"}>
            {value}
          </Text>
        </>
      )}
    </View>
  );
}

export function OrderLabel({
  o,
  group,
  hero,
  onChanged,
  offline = false,
}: {
  o: MyOrderRow;
  group: Group;
  hero: boolean;
  onChanged: () => void;
  offline?: boolean;
}) {
  const t = useTranslations("orders");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const counters = useCounters();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const like = likeOf(o);
  const sentence = sentenceOf(like);
  const open = () => router.push(orderHref(o.id) as Href);
  const status = o.last_event
    ? ((o.status_name as Record<string, string> | null)?.[locale] ?? null)
    : null;

  if (group === "done")
    return (
      <Card
        padded={false}
        onPress={open}
        testID="order-row"
        accessibilityLabel={`${o.lines_summary?.first_name ?? o.reference}, ${t(`sentence.${sentence}`)}`}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 10,
            minHeight: 56,
          }}
        >
          <ProductPhoto
            url={o.lines_summary?.photo?.thumb_url}
            seed={o.id}
            category={null}
            size={36}
            radius={theme.radii.sm}
          />
          <View style={{ flex: 1 }}>
            <Text weight={700} size={13.5} numberOfLines={1}>
              {o.lines_summary?.first_name ?? o.reference}
            </Text>
            <Text size={12.5} tone="muted" numberOfLines={1}>
              {o.store?.name} · {t(`sentence.${sentence}`)}
            </Text>
          </View>
          <Text face="mono" size={12.5}>
            {formatDinars(o.total, locale)} {t("dt")}
          </Text>
        </View>
      </Card>
    );

  const answerReceived = async () => {
    setBusy(true);
    await received(o.id).catch(() => undefined);
    counters.reload().catch(() => undefined);
    setBusy(false);
    onChanged();
  };
  const confirm = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await confirmMine(o.id);
      counters.reload().catch(() => undefined);
      onChanged();
    } catch (e) {
      setFailed(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("quick.failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const count = o.lines_summary?.count ?? 1;
  const stubLabel = t(`stub.${sentence === "delivered" ? "delivered" : "expected"}`);
  const day = dayParts(o.expected_on);
  const answers =
    o.next_action === "confirm" || o.next_action === "answer_received" || owes(like) || !!failed;

  return (
    <Card padded={false} accent={group === "toYou" ? "red" : undefined} testID="order-row">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${o.store?.name ?? ""}, ${t(`sentence.${sentence}`)}`}
        accessibilityHint={t("open")}
        onPress={open}
        style={({ pressed }) => ({
          paddingHorizontal: 14,
          paddingTop: 14,
          paddingBottom: answers ? 10 : 14,
          gap: 10,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <View style={{ flexDirection: "row", gap: 12 }}>
          <ProductPhoto
            url={o.lines_summary?.photo?.thumb_url}
            seed={o.id}
            category={null}
            size={hero ? 64 : 48}
          />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text
              face={hero ? "display" : "sans"}
              weight={700}
              size={hero ? 16 : 13.5}
              numberOfLines={1}
            >
              {o.store?.name}
            </Text>
            <Text face="mono" size={11} tone="muted" numberOfLines={1}>
              {`${o.reference} · `}
              {t("placedOn", {
                date: format.dateTime(new Date(o.created_at), {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            </Text>
            <Text face="display" weight={700} size={hero ? 17 : 15} numberOfLines={2}>
              {t(`sentence.${sentence}`)}
            </Text>
            <Text size={12.5} tone="muted" numberOfLines={1}>
              {o.lines_summary?.first_name}
              {count > 1 ? ` + ${count - 1}` : ""}
            </Text>
          </View>
          <Icon name="chevronRight" size={20} tone="muted" />
        </View>

        <RouteDots order={like} />

        {o.last_message ? (
          <View
            testID="order-last-message"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minHeight: 36,
              paddingHorizontal: 10,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
            }}
          >
            <Icon name="chat" size={14} tone="muted" />
            <View
              style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Text size={12.5} tone="muted">
                {o.last_message.mine ? t("lastMine") : t("lastTheirs")}
              </Text>
              <OwnWords size={12.5} words={o.last_message.preview} />
            </View>
            <Badge count={o.unread} hot />
          </View>
        ) : null}

        {o.last_event && status && ["shipped", "delivered"].includes(o.status) ? (
          <View
            testID="order-track"
            accessible
            accessibilityLabel={`${t("track")}: ${status}`}
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
          >
            <Icon name="truck" size={14} tone="muted" />
            <Text size={12.5} numberOfLines={1} style={{ flexShrink: 1 }}>
              <Text size={12.5} weight={700}>
                {status}
              </Text>
              <Text face="mono" size={11} tone="muted">
                {` · ${format.dateTime(new Date(o.last_event.at), {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}${o.delivery_company ? ` · ${o.delivery_company}` : ""}`}
              </Text>
            </Text>
          </View>
        ) : null}

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            gap: 12,
            paddingTop: 10,
            borderTopWidth: 1,
            borderStyle: "dashed",
            borderTopColor: theme.colors.lineHi,
          }}
        >
          <View style={{ flex: 1 }}>
            {hero ? (
              <DayStub iso={o.expected_on} label={stubLabel} />
            ) : (
              <View style={{ gap: 1 }}>
                <Text caps size={10} weight={600} tone="warnText">
                  {stubLabel}
                </Text>
                <Text weight={700} size={13.5} numberOfLines={1}>
                  {day
                    ? format.dateTime(day.date, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })
                    : "—"}
                </Text>
              </View>
            )}
          </View>
          <View style={{ alignItems: "flex-end", gap: 4 }}>
            {hero ? (
              <Text caps size={10} tone="muted">
                {t("toCourier")}
              </Text>
            ) : null}
            <PriceTag
              amount={formatDinars(o.total, locale)}
              unit={t("dt")}
              label={`${t("toCourier")}: ${formatDinars(o.total, locale)} ${t("dt")}`}
              size={hero ? "md" : "sm"}
              style={{ alignSelf: "flex-end" }}
            />
            {o.tracking_number ? (
              <Text face="mono" size={11} tone="muted">
                {o.tracking_number}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>

      {answers ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
          {o.next_action === "confirm" ? (
            <>
              <Text size={12.5} tone="muted">
                {t("quick.confirmNote")}
              </Text>
              <Button
                testID="quick-confirm"
                label={t("quick.confirm")}
                loading={busy}
                disabled={busy || offline}
                onPress={() => void confirm()}
                block
              />
            </>
          ) : o.next_action === "answer_received" ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                testID="quick-received"
                label={t("quick.yes")}
                loading={busy}
                disabled={busy || offline}
                onPress={() => void answerReceived()}
                style={{ flex: 1 }}
                block
              />
              <Button
                variant="outline"
                icon="alert"
                label={t("quick.no")}
                onPress={open}
                style={{ flex: 1 }}
                block
              />
            </View>
          ) : owes(like) ? (
            <Button label={t(`next.${o.next_action as "answer_received"}`)} onPress={open} block />
          ) : null}
          {failed ? (
            <Text size={12.5} tone="redText" accessibilityRole="alert">
              {failed}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
