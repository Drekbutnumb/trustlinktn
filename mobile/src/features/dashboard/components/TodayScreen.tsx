import { router, type Href } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { Button, Card, Divider, Icon, SectionLabel, Text } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import { DashboardFrame } from "../frame/DashboardFrame";
import { refreshDashboardCounts } from "../frame/head";
import { useErrorText, useLoad } from "../hooks";
import { barHeight, deltaKey, sameDay, taskHref, taskValues, tokenOfVar } from "../logic";
import {
  confirmOrder,
  declineOutOfStock,
  getBench,
  getGlance,
  getToday,
  wentWell,
  type Glance,
  type Task,
} from "../web/api";
import { GROUP_COLOR, GROUPS, TASK_LOOK, TILES } from "../web/data";
import { LoadBlock } from "./parts";

/**
 * "Ma boutique › Aujourd'hui" (drawing dashboard-desktop, tab today; the website's TodayScreen): what
 * waits and the most urgent, what moved since yesterday, the four tiles, then the queue of the day by
 * deadline (before tonight, before tomorrow night, when you can), each task done on the spot, and
 * the last seven days. Pull to refresh.
 */
export function TodayScreen() {
  const [round, setRound] = useState(0);
  return (
    <DashboardFrame tab="today" onRefresh={() => setRound((n) => n + 1)} testID="today-screen">
      <Today round={round} />
    </DashboardFrame>
  );
}

function Today({ round }: { round: number }) {
  const t = useTranslations("dashboard.today");
  const locale = useLocale();
  const format = useFormatter();
  const errorText = useErrorText();
  const key = String(round);
  const today = useLoad((s) => getToday(s), key);
  const glance = useLoad((s) => getGlance(s), key);
  // the reply tile also says the category's median ("médiane du Marché", drawn), when known
  const bench = useLoad((s) => getBench(s), key);
  const median = bench.data?.rows.find((r) => r.key === "reply_time")?.median ?? null;

  const reload = async () => {
    await Promise.all([today.reload(), glance.reload(), refreshDashboardCounts()]);
  };

  const groups = (today.data?.groups ?? []).filter((g) => g.tasks.length);
  const count = groups.reduce((n, g) => n + g.tasks.length, 0);
  const g = glance.data;
  const first = g?.most_urgent as Task | null | undefined;
  const dt = t("dt");
  const delta = g ? deltaKey(g.orders_today, g.orders_yesterday) : null;
  const tiles: { k: (typeof TILES)[number]; v: string; sub: string }[] = g
    ? [
        {
          k: "orders_today",
          v: String(g.orders_today),
          sub: t(`tileSub.${delta!.key}`, { n: delta!.n }),
        },
        { k: "to_ship", v: String(g.to_ship), sub: t("tileSub.toShip") },
        {
          k: "cash",
          v: `${formatDinars(g.cash_waiting, locale)} ${dt}`,
          sub: t("tileSub.cash", { n: g.cash_parcels }),
        },
        {
          k: "reply",
          v: g.reply_hours != null ? t("hours", { h: Math.round(g.reply_hours) }) : "—",
          sub:
            g.reply_hours == null
              ? t("tileSub.replyNone")
              : median != null
                ? t("tileSub.replyMedian", { h: Math.max(1, Math.round(median / 60)) })
                : t("tileSub.reply"),
        },
      ]
    : [];
  const tomorrow = today.data ? new Date(Date.parse(today.data.now) + 86_400_000) : null;

  return (
    <View style={{ gap: 18 }} testID="today">
      {g ? (
        <View style={{ gap: 10 }}>
          <View style={{ gap: 4 }}>
            <Text face="display" weight={700} size={27} lineHeight={32} testID="today-hero">
              {count ? t("hero", { n: count }) : t("empty.title")}
            </Text>
            {first ? (
              <Text tone="muted" size={14}>
                {t("first", { what: t(`kinds.${first.kind}.title`, taskValues(first, locale)) })}
              </Text>
            ) : null}
          </View>
          <Since glance={g} />
        </View>
      ) : (
        <LoadBlock
          loading={glance.loading}
          error={glance.error ? errorText(glance.error) : null}
          onRetry={() => void glance.reload()}
          lines={1}
        />
      )}

      {tiles.length ? <Tiles tiles={tiles} /> : null}

      <View style={{ gap: 12 }}>
        <SectionLabel dot="redText">{t("queue", { n: count })}</SectionLabel>
        {!today.data ? (
          <LoadBlock
            loading={today.loading}
            error={today.error ? errorText(today.error) : null}
            onRetry={() => void today.reload()}
          />
        ) : count === 0 ? (
          <Card>
            <View style={{ alignItems: "center", paddingVertical: 24, gap: 6 }}>
              <Text face="display" weight={700} size={22} align="center">
                {t("empty.title")}
              </Text>
              <Text tone="muted" size={13.5} align="center">
                {t("empty.text")}
              </Text>
            </View>
          </Card>
        ) : (
          GROUPS.map((gk) => {
            const group = groups.find((x) => x.key === gk);
            if (!group) return null;
            const tone = tokenOfVar(GROUP_COLOR[gk], "faint");
            return (
              <View key={gk} style={{ gap: 8 }} testID={`today-group-${gk}`}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ width: 7, height: 7, borderRadius: 4 }}>
                    <Dot tone={tone} />
                  </View>
                  <Text caps size={10.5} weight={700} tone={tone}>
                    {t(`groups.${gk}`)}
                  </Text>
                  <Text face="mono" size={10.5} tone="faint">
                    {gk === "tomorrow" && tomorrow
                      ? format.dateTime(tomorrow, {
                          weekday: "short",
                          day: "2-digit",
                          month: "2-digit",
                        })
                      : gk === "tomorrow"
                        ? ""
                        : t(`groupWhen.${gk}`)}
                  </Text>
                </View>
                <Card padded={false}>
                  {group.tasks.map((task, i) => (
                    <View key={task.key}>
                      {i > 0 ? <Divider /> : null}
                      <TaskRow task={task} onDone={reload} />
                    </View>
                  ))}
                </Card>
              </View>
            );
          })
        )}
      </View>

      {g ? <Week glance={g} /> : null}
    </View>
  );
}

function Dot({ tone }: { tone: ReturnType<typeof tokenOfVar> }) {
  const t = useTheme();
  return <View style={{ flex: 1, borderRadius: 4, backgroundColor: t.colors[tone] }} />;
}

/** "Depuis hier 14:05 · 3 commandes · 1 question · 0 avis · 2 colis livrés". */
function Since({ glance }: { glance: Glance }) {
  const t = useTranslations("dashboard.today");
  const format = useFormatter();
  const theme = useTheme();
  return (
    <View
      testID="today-since"
      style={{
        borderWidth: 1,
        borderColor: theme.colors.line,
        borderRadius: theme.radii.md,
        paddingHorizontal: 12,
        paddingVertical: 9,
        gap: 6,
      }}
    >
      <Text caps size={10.5} tone="muted">
        {t("since", {
          at: format.dateTime(new Date(glance.since.at), { hour: "2-digit", minute: "2-digit" }),
        })}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 }}>
        {(["orders", "questions", "reviews", "delivered"] as const).map((k) => (
          <Text key={k} size={12.5} tone="muted">
            <Text face="display" weight={700} size={15}>
              {glance.since[k]}
            </Text>{" "}
            {t(`sinceWhat.${k}`, { n: glance.since[k] })}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** The four tiles, two by two on the phone (as the website under 760 px). */
function Tiles({ tiles }: { tiles: { k: (typeof TILES)[number]; v: string; sub: string }[] }) {
  const t = useTranslations("dashboard.today");
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        borderWidth: 1,
        borderColor: theme.colors.line2,
        borderRadius: theme.radii.tile,
        backgroundColor: theme.colors.input,
        overflow: "hidden",
      }}
    >
      {tiles.map((x, i) => (
        <View
          key={x.k}
          style={{
            width: "50%",
            paddingHorizontal: 14,
            paddingVertical: 12,
            gap: 2,
            borderColor: theme.colors.line2,
            borderEndWidth: i % 2 === 0 ? 1 : 0,
            borderTopWidth: i >= 2 ? 1 : 0,
          }}
        >
          <Text caps size={10.5} tone="muted" numberOfLines={1}>
            {t(`tiles.${x.k}`)}
          </Text>
          <Text
            face="display"
            weight={700}
            size={23}
            testID={`tile-${x.k}`}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {x.v}
          </Text>
          <Text size={12} tone="muted" lineHeight={16}>
            {x.sub}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** "7 derniers jours": orders per day, today last in red, and the week against the one before. */
function Week({ glance }: { glance: Glance }) {
  const t = useTranslations("dashboard.today");
  const format = useFormatter();
  const theme = useTheme();
  const most = Math.max(1, ...glance.week.map((d) => d.orders));
  const diff = deltaKey(glance.week_total, glance.week_before);
  return (
    <View style={{ gap: 10 }} testID="today-week">
      <SectionLabel dot="redText">{t("week.k")}</SectionLabel>
      <View
        style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, height: 74 }}
        accessibilityLabel={t("week.k")}
      >
        {glance.week.map((d, i) => (
          <View
            key={d.day}
            style={{ flex: 1, alignItems: "center", gap: 4 }}
            accessible
            accessibilityLabel={`${d.day}: ${d.orders}`}
          >
            <View
              style={{
                width: "100%",
                height: barHeight(d.orders, most),
                borderRadius: theme.radii.bar,
                backgroundColor:
                  i === glance.week.length - 1 ? theme.colors.red : theme.colors.lineHi,
              }}
            />
            <Text face="mono" size={10} tone="muted">
              {format.dateTime(new Date(`${d.day}T12:00:00`), { weekday: "narrow" })}
            </Text>
          </View>
        ))}
      </View>
      <Text size={13} tone="muted">
        {t("week.total", { n: glance.week_total })} {t(`week.${diff.key}`, { n: diff.n })}
      </Text>
    </View>
  );
}

function TaskRow({ task, onDone }: { task: Task; onDone: () => Promise<void> }) {
  const t = useTranslations("dashboard.today");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const errorText = useErrorText();
  const look = TASK_LOOK[task.kind] ?? { icon: "clock" as const, color: "var(--muted)" };
  const tone = tokenOfVar(look.color);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const o = task.order;
  const values = taskValues(task, locale);
  const href = taskHref(task);
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await onDone();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const due = task.deadline
    ? sameDay(new Date(task.deadline), new Date())
      ? format.dateTime(new Date(task.deadline), { hour: "2-digit", minute: "2-digit" })
      : format.dateTime(new Date(task.deadline), {
          weekday: "short",
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
    : null;
  const open = () => router.push(href as Href);
  return (
    <View
      style={{ flexDirection: "row", gap: 12, paddingHorizontal: 14, paddingVertical: 14 }}
      testID="today-task"
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 19,
          borderWidth: 2.5,
          borderColor: theme.colors.line2,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={look.icon} size={15} tone={tone} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text caps size={10.5} weight={700} tone={tone} style={{ flex: 1 }} numberOfLines={1}>
            {t(`kinds.${task.kind}.k`)}
          </Text>
          {due ? (
            <Text face="mono" size={11} weight={600} tone="muted">
              {due}
            </Text>
          ) : null}
        </View>
        <Text weight={700} size={14.5} lineHeight={20}>
          {t(`kinds.${task.kind}.title`, values)}
        </Text>
        <Text tone="muted" size={13}>
          {task.kind === "low_stock" && task.product?.days_left == null
            ? t("kinds.low_stock.subNoSales", values)
            : t(`kinds.${task.kind}.sub`, values)}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          {task.kind === "order_finished" && o ? (
            <Button
              label={t("wentWell")}
              size="sm"
              disabled={busy}
              onPress={() => void act(() => wentWell(o.id))}
            />
          ) : null}
          {task.kind === "order_to_confirm" && o ? (
            <>
              <Button
                label={t("confirm")}
                size="sm"
                disabled={busy}
                testID="today-confirm"
                onPress={() => void act(() => confirmOrder(o.id))}
              />
              <Button
                label={t("declineStock")}
                size="sm"
                variant="secondary"
                disabled={busy}
                onPress={() => void act(() => declineOutOfStock(o.id))}
              />
            </>
          ) : null}
          {task.kind === "order_to_ship" ? (
            <Button label={t(`kinds.${task.kind}.go`)} size="sm" onPress={open} />
          ) : (
            <Button
              label={task.kind === "order_to_confirm" ? t("see") : t(`kinds.${task.kind}.go`)}
              size="sm"
              variant="secondary"
              haptic={false}
              onPress={open}
            />
          )}
        </View>
        {error ? (
          <Text size={12.5} tone="redText" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
