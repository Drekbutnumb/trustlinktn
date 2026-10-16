import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Card, Divider, Icon, SectionLabel, Skeleton, Text } from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import type { Tier } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { dashboardHref } from "@/lib/routes";
import { getItem, setItem } from "@/lib/storage";
import { tierLook } from "@/lib/tiers";
import { useTheme } from "@/theme";

import { DashboardFrame } from "../frame/DashboardFrame";
import { refreshDashboardCounts } from "../frame/head";
import { useErrorText, useLoad } from "../hooks";
import {
  barHeight,
  deltaKey,
  groupTone,
  publicSide,
  sameDay,
  taskHref,
  taskTone,
  taskValues,
  tokenOfVar,
  urgentNow,
  visibleGroups,
} from "../logic";
import {
  confirmOrder,
  declineOutOfStock,
  getBench,
  getGlance,
  getReputation,
  getToday,
  getWatch,
  restoreTasks,
  snoozeTask,
  wentWell,
  type Glance,
  type Task,
} from "../web/api";
import { GROUPS, TASK_LOOK, TILES, UNDO_MS, WATCH_MINI } from "../web/data";
import { doneKey, readDone, type DoneRow } from "../web/tools";
import { LoadBlock } from "./parts";

/** What a task's first action gives in "Fait aujourd'hui" (each with its words). */
type Result = "confirmed" | "declined" | "wentWell";

/** An action waiting for its "Annuler" time before it is sent. */
interface Pending {
  timer: ReturnType<typeof setTimeout>;
  work: () => Promise<unknown>;
}

/**
 * "Ma boutique › Aujourd'hui" (drawing dashboard-desktop, tab today; the website's TodayScreen): what
 * waits and the most urgent, the four tiles two by two, then the queue of the day by deadline
 * (before tonight, before tomorrow night, when you can), each task done on the spot. A task
 * without a hard deadline can wait until tomorrow ("Rappeler demain"; "Les remettre" brings them
 * back). A task done here goes to "Fait aujourd'hui" with "Annuler" for a few seconds before it is
 * sent (the list is kept on this phone for the day). Under the queue: what moved since yesterday,
 * the last seven days, the stores followed, what the public sees. Pull to refresh. The website's J / K keys have no phone
 * form (a tap does the same).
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
  const tShell = useTranslations("shell.dashboard");
  const tTile = useTranslations("app.dashboard.tiles");
  const td = useTranslations("dashboard.today.later");
  const locale = useLocale();
  const format = useFormatter();
  const errorText = useErrorText();
  // the guide "Premiers pas" lights the four tiles up ("Aujourd'hui")
  const anchor = useGuideAnchor("today");
  const [again, setAgain] = useState(0);
  const key = `${round}-${again}`;
  const today = useLoad((s) => getToday(s), key);
  const glance = useLoad((s) => getGlance(s), key);
  // the reply tile also says the category's median ("médiane du Marché", drawn), when known
  const bench = useLoad((s) => getBench(s), key);
  const median = bench.data?.rows.find((r) => r.key === "reply_time")?.median ?? null;
  // "Fait aujourd'hui": this phone's list of the day, and the actions still in their undo time
  const [done, setDone] = useState<DoneRow[]>(() => readDone(getItem(doneKey(new Date()))));
  const [waiting, setWaiting] = useState<Set<string>>(() => new Set());
  const pending = useRef<Map<string, Pending>>(new Map());
  const [note, setNote] = useState<string | null>(null);

  const reload = useCallback(() => {
    setAgain((n) => n + 1);
    void refreshDashboardCounts();
  }, []);
  const keep = useCallback((update: (rows: DoneRow[]) => DoneRow[]) => {
    setDone((rows) => {
      const next = update(rows);
      // a per-phone convenience, never a fact (a locked store keeps it for this visit only)
      setItem(doneKey(new Date()), JSON.stringify(next));
      return next;
    });
  }, []);
  const unwait = (k: string) =>
    setWaiting((w) => {
      const next = new Set(w);
      next.delete(k);
      return next;
    });

  // leaving the page sends what still waits for its "Annuler" time
  useEffect(() => {
    const map = pending.current;
    return () => {
      for (const p of map.values()) {
        clearTimeout(p.timer);
        void p.work().catch(() => undefined);
      }
      map.clear();
    };
  }, []);

  /** A task's action: shown done at once, sent after the "Annuler" time. */
  const perform = (task: Task, result: Result, work: () => Promise<unknown>) => {
    if (pending.current.has(task.key)) return;
    setNote(null);
    const row: DoneRow = {
      key: task.key,
      title: t(`kinds.${task.kind}.title`, taskValues(task, locale)),
      result: td(`results.${result}`),
      at: new Date().toISOString(),
    };
    const timer = setTimeout(async () => {
      pending.current.delete(task.key);
      try {
        await work();
      } catch {
        setNote(td("failed"));
        keep((rows) => rows.filter((r) => r.key !== task.key));
      }
      unwait(task.key);
      reload();
    }, UNDO_MS);
    pending.current.set(task.key, { timer, work });
    setWaiting((w) => new Set(w).add(task.key));
    keep((rows) => [...rows.filter((r) => r.key !== task.key), row]);
  };
  const undo = (k: string) => {
    const p = pending.current.get(k);
    if (!p) return;
    clearTimeout(p.timer);
    pending.current.delete(k);
    unwait(k);
    keep((rows) => rows.filter((r) => r.key !== k));
  };
  const snooze = (task: Task) => {
    setNote(null);
    void snoozeTask(task.key).then(reload, (e: unknown) => setNote(errorText(e)));
  };
  const putBack = () => void restoreTasks().then(reload, () => setNote(td("failed")));

  const groups = useMemo(
    () => visibleGroups(today.data?.groups ?? [], waiting),
    [today.data, waiting],
  );
  const count = groups.reduce((n, g) => n + g.tasks.length, 0);
  const snoozed = today.data?.snoozed ?? 0;
  const g = glance.data;
  const first = urgentNow(
    g?.most_urgent as Task | null | undefined,
    groups as { tasks: Task[] }[],
    waiting,
  );
  const dt = t("dt");
  const delta = g ? deltaKey(g.orders_today, g.orders_yesterday) : null;
  // a tile shows the phone's short line; its accessible name says the website's whole line
  const medianH = median != null ? Math.max(1, Math.round(median / 60)) : null;
  const tiles: TileData[] = g
    ? [
        {
          k: "orders_today",
          label: tTile("ordersToday"),
          v: String(g.orders_today),
          sub: tTile(delta!.key, { n: delta!.n }),
          full: t(`tileSub.${delta!.key}`, { n: delta!.n }),
        },
        {
          k: "to_ship",
          label: t("tiles.to_ship"),
          v: String(g.to_ship),
          sub: t("tileSub.toShip"),
          full: t("tileSub.toShip"),
        },
        {
          k: "cash",
          label: t("tiles.cash"),
          v: formatDinars(g.cash_waiting, locale),
          unit: dt,
          sub: tTile("cash", { n: g.cash_parcels }),
          full: t("tileSub.cash", { n: g.cash_parcels }),
        },
        {
          k: "reply",
          label: t("tiles.reply"),
          v: g.reply_hours != null ? t("hours", { h: Math.round(g.reply_hours) }) : "—",
          sub:
            g.reply_hours == null
              ? tTile("replyNone")
              : medianH != null
                ? tTile("replyMedian", { h: medianH })
                : t("tileSub.reply"),
          full:
            g.reply_hours == null
              ? t("tileSub.replyNone")
              : medianH != null
                ? t("tileSub.replyMedian", { h: medianH })
                : t("tileSub.reply"),
        },
      ]
    : [];
  const tomorrow = today.data ? new Date(Date.parse(today.data.now) + 86_400_000) : null;

  return (
    <View style={{ gap: 18 }} testID="today">
      {g ? (
        <View style={{ gap: 4 }}>
          <Text face="display" weight={700} size={24} lineHeight={29} testID="today-hero">
            {count ? t("hero", { n: count }) : t("empty.title")}
          </Text>
          {first ? (
            <Text tone="muted" size={13.5} lineHeight={19}>
              {t("first", { what: t(`kinds.${first.kind}.title`, taskValues(first, locale)) })}
            </Text>
          ) : null}
        </View>
      ) : glance.error ? (
        <LoadBlock
          loading={false}
          error={errorText(glance.error)}
          onRetry={() => void glance.reload()}
        />
      ) : (
        <HeadSkeleton />
      )}

      <View {...anchor}>
        {tiles.length ? <Tiles tiles={tiles} /> : glance.error ? null : <TilesSkeleton />}
      </View>

      <View style={{ gap: 12 }}>
        {/* the count only once the queue is read (never "· 0" beside skeletons) */}
        <SectionLabel dot="redText">
          {today.data ? t("queue", { n: count }) : tShell("tour.steps.today.title")}
        </SectionLabel>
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
            const tone = groupTone(gk);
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
                      <TaskRow task={task} onAct={perform} onSnooze={snooze} />
                    </View>
                  ))}
                </Card>
              </View>
            );
          })
        )}
        {snoozed > 0 ? (
          <View
            testID="today-snoozed"
            style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}
          >
            <Icon name="clock" size={13} tone="muted" />
            <Text size={12.5} tone="muted">
              {td("snoozed", { n: snoozed })}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={putBack}
              testID="today-restore"
              hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
            >
              <Text size={12.5} weight={700} style={{ textDecorationLine: "underline" }}>
                {td("restore")}
              </Text>
            </Pressable>
          </View>
        ) : null}
        {note ? (
          <Text size={12.5} tone="redText" accessibilityRole="alert">
            {note}
          </Text>
        ) : null}
        {done.length ? <DoneList rows={done} waiting={waiting} onUndo={undo} /> : null}
      </View>

      {g ? <Since glance={g} /> : null}
      {g ? <Week glance={g} /> : null}
      <WatchMini round={String(round)} />
      <PublicState round={String(round)} />
    </View>
  );
}

function Dot({ tone }: { tone: ReturnType<typeof tokenOfVar> }) {
  const t = useTheme();
  return <View style={{ flex: 1, borderRadius: 4, backgroundColor: t.colors[tone] }} />;
}

/** "Fait aujourd'hui · N": the stamp, the task, what was done; "Annuler" while it is not sent. */
function DoneList({
  rows,
  waiting,
  onUndo,
}: {
  rows: DoneRow[];
  waiting: ReadonlySet<string>;
  onUndo: (key: string) => void;
}) {
  const td = useTranslations("dashboard.today.later");
  const theme = useTheme();
  return (
    <View style={{ gap: 6, marginTop: 6 }} testID="today-done">
      <SectionLabel dot="redText">{td("doneK", { n: rows.length })}</SectionLabel>
      {[...rows].reverse().map((d) => (
        <View
          key={d.key}
          testID="today-done-row"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 44,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line2,
          }}
        >
          <View
            style={{
              borderWidth: 2,
              borderColor: theme.colors.green,
              borderRadius: theme.radii.xs,
              paddingHorizontal: 5,
              transform: [{ rotate: "-3deg" }],
            }}
          >
            <Text caps face="mono" size={10} weight={700} tone="green">
              {td("stamp")}
            </Text>
          </View>
          <Text size={13} tone="muted" numberOfLines={1} style={{ flex: 1 }}>
            {d.title}
          </Text>
          <Text size={13} weight={700}>
            {d.result}
          </Text>
          {waiting.has(d.key) ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onUndo(d.key)}
              testID="today-undo"
              hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
            >
              <Text size={12.5} weight={700} style={{ textDecorationLine: "underline" }}>
                {td("undo")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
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

/** A tile's figure: its key and name, the number (and its unit), its short line and the whole one. */
interface TileData {
  k: (typeof TILES)[number];
  label: string;
  v: string;
  unit?: string;
  sub: string;
  full: string;
}

/**
 * The four tiles, two by two on the phone (as the website under 760 px): mono figures, short (one
 * line under the figure; the whole line is the tile's accessible name).
 */
function Tiles({ tiles }: { tiles: TileData[] }) {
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
          accessible
          accessibilityLabel={`${x.label} : ${x.v}${x.unit ? ` ${x.unit}` : ""}. ${x.full}`}
          style={{
            width: "50%",
            minHeight: 72,
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderColor: theme.colors.line2,
            borderEndWidth: i % 2 === 0 ? 1 : 0,
            borderTopWidth: i >= 2 ? 1 : 0,
          }}
        >
          <Text caps size={10} tone="muted" numberOfLines={1}>
            {x.label}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
            <Text
              face="mono"
              weight={700}
              size={28}
              lineHeight={32}
              testID={`tile-${x.k}`}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ flexShrink: 1 }}
            >
              {x.v}
            </Text>
            {x.unit ? (
              <Text face="mono" weight={700} size={13} tone="muted">
                {x.unit}
              </Text>
            ) : null}
          </View>
          <Text size={11.5} tone="muted" lineHeight={15} numberOfLines={1}>
            {x.sub}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** While the glance loads: the headline's two lines. */
function HeadSkeleton() {
  return (
    <View style={{ gap: 8 }}>
      <Skeleton height={26} width="78%" radius={8} />
      <Skeleton height={14} width="62%" radius={7} />
    </View>
  );
}

/** While the glance loads: the four tiles' place, so nothing jumps when they come. */
function TilesSkeleton() {
  const theme = useTheme();
  return <Skeleton height={162} radius={theme.radii.tile} />;
}

/** A side box's link ("Analyse ›", "Veille ›", "Réputation ›"), a 44 px tap target. */
function SideLink({ label, href }: { label: string; href: string }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(href as Href)}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: "center",
        alignSelf: "flex-start",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text size={13} weight={600} tone="muted">
        {label} ›
      </Text>
    </Pressable>
  );
}

/** "7 derniers jours": orders per day, today last in red, and the week against the one before. */
function Week({ glance }: { glance: Glance }) {
  const t = useTranslations("dashboard.today");
  const ts = useTranslations("dashboard.today.side");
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
      <SideLink label={ts("analysis")} href={dashboardHref("analysis")} />
    </View>
  );
}

/** "Chez les boutiques suivies" (drawn on the side): the watch's latest events, with Veille. */
function WatchMini({ round }: { round: string }) {
  const t = useTranslations("dashboard.today.side");
  const tm = useTranslations("dashboard.market");
  const format = useFormatter();
  const locale = useLocale();
  const theme = useTheme();
  const w = useLoad((s) => getWatch(s), round);
  const [now] = useState(() => Date.now());
  if (!w.data) return null;
  const events = w.data.events.slice(0, WATCH_MINI);
  return (
    <View style={{ gap: 4 }} testID="today-watch">
      <SectionLabel dot="redText">{t("watchK")}</SectionLabel>
      {events.length === 0 ? (
        <Text size={12.5} tone="muted" style={{ marginTop: 4 }}>
          {w.data.stores.length ? tm("watchNone") : t("watchNoStore")}
        </Text>
      ) : (
        events.map((e, i) => (
          <View
            key={`${e.product.id}-${e.at}-${i}`}
            style={{
              flexDirection: "row",
              gap: 10,
              paddingVertical: 9,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line2,
            }}
          >
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                backgroundColor: theme.colors.panel2,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text face="mono" size={10} weight={700}>
                {e.store.name.slice(0, 2).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={13} lineHeight={18}>
                <Text size={13} weight={700}>
                  {e.store.name}
                </Text>{" "}
                {tm(`event.${e.kind}`, {
                  product: e.product.name,
                  from: e.from != null ? formatDinars(e.from, locale) : "",
                  to: e.to != null ? formatDinars(e.to, locale) : "",
                })}
              </Text>
              <Text face="mono" size={10.5} tone="faint">
                {format.relativeTime(new Date(e.at), now)}
              </Text>
            </View>
          </View>
        ))
      )}
      <SideLink label={t("watch")} href={`${dashboardHref("market")}?sub=watch`} />
    </View>
  );
}

/** "Ce que le public voit" (drawn on the side): the evidence-state tier and the disputes, as on
 * the store's page (never a score), with Réputation. */
function PublicState({ round }: { round: string }) {
  const t = useTranslations("dashboard.today.side");
  const tiers = useTranslations("tiers");
  const theme = useTheme();
  const rep = useLoad((s) => getReputation(s), round);
  if (!rep.data) return null;
  const raw = rep.data.public?.tier;
  const code = (typeof raw === "string" ? raw : (raw as { code?: string } | null)?.code) as
    Tier | undefined;
  const d = publicSide(rep.data);
  return (
    <View
      testID="today-public"
      style={{
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.line2,
        backgroundColor: theme.colors.input,
        paddingHorizontal: 14,
        paddingTop: 12,
        gap: 6,
      }}
    >
      <Text caps size={10.5} tone="muted">
        {t("publicK")}
      </Text>
      {code ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: theme.colors[tokenOfVar(`var(${tierLook(code).color})`)],
            }}
          />
          <Text size={14} weight={700}>
            {tiers(`${code}.label` as "resolved.label")}
          </Text>
        </View>
      ) : null}
      <Text size={12.5} tone="muted" lineHeight={18}>
        {d.all ? t("publicSay", { n: d.all, resolved: d.resolved, open: d.open }) : t("publicNone")}
        {d.toAnswer ? ` ${t("publicAnswer", { n: d.toAnswer })}` : ""}
      </Text>
      <SideLink label={t("reputation")} href={dashboardHref("reputation")} />
    </View>
  );
}

function TaskRow({
  task,
  onAct,
  onSnooze,
}: {
  task: Task;
  onAct: (task: Task, result: Result, work: () => Promise<unknown>) => void;
  onSnooze: (task: Task) => void;
}) {
  const t = useTranslations("dashboard.today");
  const td = useTranslations("dashboard.today.later");
  const locale = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const look = TASK_LOOK[task.kind] ?? { icon: "clock" as const, color: "var(--muted)" };
  const tone = taskTone(task.kind);
  const o = task.order;
  const values = taskValues(task, locale);
  const href = taskHref(task);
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
              onPress={() => onAct(task, "wentWell", () => wentWell(o.id))}
            />
          ) : null}
          {task.kind === "order_to_confirm" && o ? (
            <>
              <Button
                label={t("confirm")}
                size="sm"
                testID="today-confirm"
                onPress={() => onAct(task, "confirmed", () => confirmOrder(o.id))}
              />
              <Button
                label={t("declineStock")}
                size="sm"
                variant="secondary"
                onPress={() => onAct(task, "declined", () => declineOutOfStock(o.id))}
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
          {task.snoozable ? (
            <Button
              label={td("snooze")}
              size="sm"
              variant="subtle"
              icon="clock"
              haptic={false}
              testID="today-snooze"
              onPress={() => onSnooze(task)}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}
