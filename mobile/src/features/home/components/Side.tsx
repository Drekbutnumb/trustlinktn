/**
 * The website's right column of the Litiges view, as sections of the phone's one column: what is
 * due ("VOS ÉCHÉANCES"), "MES LITIGES", the followed stores (a horizontal strip), the platform's
 * week and the footer links. Parts that need the reader appear only when signed in. (The welcome
 * card and the home tour became the guide "Premiers pas", `@/features/guide`.)
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { DateTimeFormatOptions } from "use-intl";

import { Card, hitSlopFor, Icon, ScalePressable, ScrollRow, Text, tick } from "@/components/ui";
import { FactLinks } from "@/features/info";
import { useCounters, useMe } from "@/lib/api";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { ROUTES, scanReportHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { agendaSub, barHeight, MINE_TILES, NEWS_TONE, type DeadlineItem } from "../data";
import { initialsOf } from "../web/adapters";
import {
  getClaimCounts,
  getDeadlines,
  getStoreNews,
  getSuggestedStores,
  getWeekStats,
  type StoreNews as StoreNewsOut,
} from "../web/api";
import { useFollowedStores } from "../web/components/FollowedStores";
import { Dot, Section, useLoad } from "./parts";

/* ---------------------------------------------------------------- VOS ÉCHÉANCES */

/** The next seven days, a dot on each day something is due; a day tapped shows that day only. */
export function Agenda({ refreshKey }: { refreshKey: number }) {
  const t = useTranslations("home.agenda");
  const format = useFormatter();
  const theme = useTheme();
  const { isSignedIn } = useMe();
  const data = useLoad(getDeadlines, isSignedIn, refreshKey);
  const [picked, setPicked] = useState<string | null>(null);
  if (!data) return null;
  const day = (iso: string, opts: DateTimeFormatOptions) =>
    format.dateTime(new Date(`${iso}T12:00:00Z`), opts);
  const items = data.days
    .filter((d) => picked === null || d.date === picked)
    .flatMap((d) => d.items.map((it) => ({ ...it, date: d.date })));
  // a whole-day item (the parcels to hand over today) shows its day without an hour
  const when = (date: string, it: DeadlineItem) => {
    const dayWord = date === data.from ? t("today") : day(date, { weekday: "short" });
    if (it.all_day) return dayWord;
    return `${dayWord} ${format.dateTime(new Date(it.deadline), {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  };

  return (
    <Card testID="agenda">
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text
            caps
            tone="redText"
            size={10.5}
            weight={600}
            style={{ flex: 1 }}
            accessibilityRole="header"
          >
            {t("title")}
          </Text>
          <Text face="mono" size={10.5} tone="faint">
            {t("range", {
              from: day(data.from, { day: "numeric", month: "short" }),
              to: day(data.to, { day: "numeric", month: "short" }),
            })}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {data.days.map((d, i) => {
            const on = picked === d.date;
            return (
              <Pressable
                key={d.date}
                accessibilityRole="button"
                aria-selected={on}
                accessibilityLabel={t("dayAria", {
                  date: day(d.date, { weekday: "long", day: "numeric" }),
                  n: d.items.length,
                })}
                onPress={() => {
                  tick();
                  setPicked(on ? null : d.date);
                }}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 58,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  borderRadius: theme.radii.md,
                  borderWidth: 1,
                  borderColor: on ? theme.colors.lineHi : "transparent",
                  backgroundColor: on || pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Text
                  face="mono"
                  size={10}
                  weight={i === 0 ? 700 : 500}
                  tone={i === 0 ? "redText" : "faint"}
                >
                  {day(d.date, { weekday: "narrow" }).toUpperCase()}
                </Text>
                <Text face="display" size={15} weight={700} lineHeight={16}>
                  {day(d.date, { day: "numeric" })}
                </Text>
                <View style={{ flexDirection: "row", gap: 3, height: 6 }}>
                  {d.items.slice(0, 3).map((it, k) => (
                    <Dot key={k} size={6} tone={it.mine ? "red" : "lineHi"} />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.line2, paddingTop: 6 }}>
          {items.length > 0 ? (
            items.map((it, i) => {
              const sub = agendaSub(it);
              return (
                <Pressable
                  key={i}
                  accessibilityRole="link"
                  testID={`agenda-item-${it.kind}`}
                  // the page where it is done: a dispute, an order, "Ma boutique › Commandes"
                  onPress={() => router.push(it.link as Href)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 9,
                    minHeight: 44,
                    paddingHorizontal: 6,
                    borderRadius: theme.radii.pill,
                    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  })}
                >
                  <Dot tone={it.mine ? "red" : "lineHi"} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    {/* two lines: "La boutique confirme la commande" stays whole beside its hour */}
                    <Text weight={700} size={13} numberOfLines={2}>
                      {t(`kind.${it.kind}`, { mine: it.mine ? "yes" : "no", n: it.count ?? 0 })}
                    </Text>
                    {sub ? (
                      <Text size={11.5} tone="muted" numberOfLines={1}>
                        {sub}
                      </Text>
                    ) : null}
                  </View>
                  <Text face="mono" size={11} weight={600} tone={it.mine ? "warnText" : "faint"}>
                    {when(it.date, it)}
                  </Text>
                </Pressable>
              );
            })
          ) : (
            <Text size={12.5} tone="muted" style={{ paddingVertical: 6 }}>
              {picked === null ? t("nothingWeek") : t("nothing")}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Dot size={6} tone="red" />
            <Text size={11} tone="faint">
              {t("mine")}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Dot size={6} tone="lineHi" />
            <Text size={11} tone="faint">
              {t("theirs")}
            </Text>
          </View>
        </View>
      </View>
    </Card>
  );
}

/* ---------------------------------------------------------------- MES LITIGES */

/** "MES LITIGES": what waits for the reader, in four numbers (the full list is Mes litiges). */
export function MineTiles({ refreshKey }: { refreshKey: number }) {
  const t = useTranslations("home.side.mine");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const { isSignedIn } = useMe();
  const { counters } = useCounters();
  const counts = useLoad(getClaimCounts, isSignedIn, refreshKey) as Record<string, number> | null;
  if (!isSignedIn) return null;
  const n = counters?.disputes_to_answer ?? 0;
  const open = () => router.push(ROUTES.disputes as Href);
  return (
    <Section
      title={t("title")}
      testID="side-mine"
      action={
        <Pressable
          accessibilityRole="link"
          onPress={open}
          // drawn as high as the section's label, 44 px to the finger
          hitSlop={{ top: 7, bottom: 7 }}
          style={{
            minHeight: 30,
            flexDirection: "row",
            alignItems: "center",
            gap: 3,
            paddingStart: 8,
          }}
        >
          <Text size={13} weight={600} tone="muted">
            {t("all")}
          </Text>
          <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
            <Icon name="chevronRight" size={13} tone="muted" strokeWidth={2.4} />
          </View>
        </Pressable>
      }
    >
      <Pressable
        accessibilityRole="link"
        onPress={open}
        testID="side-mine-counts"
        style={({ pressed }) => ({
          flexDirection: "row",
          borderRadius: theme.radii.strip,
          borderWidth: 1,
          borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
          backgroundColor: theme.colors.input,
          overflow: "hidden",
        })}
      >
        {counts ? (
          MINE_TILES.map(([k, key], i) => (
            <View
              key={k}
              style={{
                flex: 1,
                paddingStart: 11,
                paddingEnd: 6,
                paddingTop: 10,
                paddingBottom: 9,
                borderEndWidth: i < MINE_TILES.length - 1 ? 1 : 0,
                borderEndColor: theme.colors.line2,
              }}
            >
              <Text
                face="display"
                weight={700}
                size={21}
                tone={k === "toAnswer" && counts[key] > 0 ? "redText" : "text"}
              >
                {counts[key] ?? 0}
              </Text>
              <Text size={11} tone="muted" numberOfLines={1}>
                {t(`tiles.${k}`, { n: counts[key] ?? 0 })}
              </Text>
            </View>
          ))
        ) : (
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              gap: 8,
              paddingHorizontal: 14,
              paddingVertical: 12,
            }}
          >
            <Text face="display" weight={700} size={24} tone={n > 0 ? "redText" : "text"}>
              {n}
            </Text>
            <Text size={13} tone="muted">
              {t("toAnswer", { n })}
            </Text>
          </View>
        )}
      </Pressable>
    </Section>
  );
}

/* ---------------------------------------------------------------- BOUTIQUES SUIVIES */

type NewsItem = StoreNewsOut["items"][number];

/**
 * "CHEZ LES BOUTIQUES SUIVIES": what moved at the stores the reader follows, as a strip (their
 * public disputes, their products put online, a new price, back in stock, their finished orders:
 * facts only), and under it verified stores to follow (the opt-in directory: never a ranking,
 * never paid). With nothing followed yet the section is "BOUTIQUES VÉRIFIÉES" with the directory
 * only; a guest opens a store's report instead of following it. A follow here is the cards' follow
 * too (one list for the home).
 */
export function StoreNews({ refreshKey }: { refreshKey: number }) {
  const t = useTranslations("home.news");
  const sug = useTranslations("home.side.suggested");
  const card = useTranslations("home.card");
  const format = useFormatter();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const { isSignedIn } = useMe();
  const news = useLoad(getStoreNews, isSignedIn, refreshKey);
  const stores = useLoad(getSuggestedStores, true, refreshKey);
  const { ids: followed, follow } = useFollowedStores();
  const items = news?.items ?? [];
  const directory = stores ?? [];
  if (items.length === 0 && directory.length === 0) return null;
  const price = (v: string | null | undefined) =>
    v == null
      ? ""
      : `${format.number(Number(v), { maximumFractionDigits: 3 })} ${card("currency")}`;
  const fact = (n: NewsItem) =>
    t(`kind.${n.kind}`, {
      n: n.count ?? 0,
      name: n.product?.name ?? "",
      old: price(n.price_old),
      new: price(n.price_new),
    });
  return (
    <Section
      title={items.length ? t("title") : sug("title")}
      testID="side-news"
      action={
        // "Tout voir": the whole directory of verified stores (both kinds, neutral order)
        <Pressable
          accessibilityRole="link"
          testID="side-news-all"
          onPress={() => router.push(ROUTES.stores as Href)}
          // drawn as high as the section's label, 44 px to the finger
          hitSlop={{ top: 7, bottom: 7 }}
          style={{
            minHeight: 30,
            flexDirection: "row",
            alignItems: "center",
            gap: 3,
            paddingStart: 8,
          }}
        >
          <Text size={13} weight={600} tone="muted">
            {sug("all")}
          </Text>
          <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
            <Icon name="chevronRight" size={13} tone="muted" strokeWidth={2.4} />
          </View>
        </Pressable>
      }
    >
      {items.length ? (
        <ScrollRow testID="store-news">
          {items.slice(0, 6).map((n, i) => (
            <ScalePressable
              key={i}
              testID={`store-news-${n.kind}`}
              // a fact without a page (a store without a page here) is a plain row
              accessibilityRole={n.link ? "link" : "text"}
              disabled={!n.link}
              onPress={() => (n.link ? router.push(n.link as Href) : undefined)}
              style={({ pressed }) => ({
                width: 236,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                padding: 10,
                borderRadius: theme.radii.tile,
                borderWidth: 1,
                borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
                backgroundColor: theme.colors.panel,
              })}
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: theme.radii.md,
                  backgroundColor: theme.colors.screenPanel,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text face="display" weight={700} size={11.5} tone="avatarText">
                  {initialsOf(n.store.name)}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Text weight={700} size={13.5} numberOfLines={1} style={{ flexShrink: 1 }}>
                    {n.store.name}
                  </Text>
                  {n.store.verified ? (
                    <Icon name="verify" size={13} tone="redText" strokeWidth={2.4} />
                  ) : null}
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Dot size={6} tone={NEWS_TONE[n.kind]} />
                  <Text size={12} tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {fact(n)}
                  </Text>
                </View>
              </View>
              <Text face="mono" size={10.5} tone="faint">
                {format.dateTime(new Date(n.at), { day: "2-digit", month: "2-digit" })}
              </Text>
            </ScalePressable>
          ))}
        </ScrollRow>
      ) : null}
      {/* one row of chips; the directory's note ("nothing paid, nothing ranked") is the label's
          hint, as the website keeps it in the label's title */}
      {directory.length ? (
        <ScrollRow gap={6} padY={4}>
          <Text size={11.5} tone="faint" accessibilityHint={sug("note")}>
            {items.length ? sug("more") : sug("follow")}
          </Text>
          {directory.slice(0, 6).map((s) => {
            const on = followed.has(s.profile_id);
            return (
              <ScalePressable
                key={s.profile_id}
                testID={`side-store-${s.profile_id}`}
                accessibilityRole={follow ? "button" : "link"}
                aria-selected={follow ? on : undefined}
                onPress={() => {
                  if (!follow) {
                    router.push(scanReportHref(s.url) as Href);
                    return;
                  }
                  tick();
                  // the home's list of follows changes at once, and comes back on a failure
                  void follow(s.profile_id, !on).catch(() => undefined);
                }}
                hitSlop={hitSlopFor(36)}
                style={({ pressed }) => ({
                  height: 36,
                  paddingHorizontal: 12,
                  borderRadius: theme.radii.lg,
                  borderWidth: 1,
                  borderColor: on ? theme.colors.line : theme.colors.lineHi,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Text size={12.5} weight={700} tone={on ? "muted" : "text"}>
                  {s.display_name}
                </Text>
                {follow ? (
                  <Text face="mono" size={12} tone={on ? "muted" : "text"}>
                    {on ? "✓" : "+"}
                  </Text>
                ) : null}
              </ScalePressable>
            );
          })}
        </ScrollRow>
      ) : null}
    </Section>
  );
}

/* ---------------------------------------------------------------- CETTE SEMAINE */

/** "CETTE SEMAINE SUR TRUSTLINKTN": filed, answered in time, resolved, and the days. */
export function WeekStats({ refreshKey }: { refreshKey: number }) {
  const t = useTranslations("home.week");
  const format = useFormatter();
  const theme = useTheme();
  const week = useLoad(getWeekStats, true, refreshKey);
  if (!week) return null;
  const top = Math.max(1, ...week.days.map((d) => Math.max(d.filed, d.resolved)));
  const inTime =
    week.answers_due > 0
      ? format.number(week.answered_in_time / week.answers_due, { style: "percent" })
      : "—";
  const last = week.days.length - 1;
  const tiles = [
    [String(week.filed), t("filed"), false],
    [inTime, t("inTime"), false],
    [String(week.resolved), t("resolved"), true],
  ] as const;
  return (
    <Section title={t("title")} testID="side-week">
      <View
        style={{
          flexDirection: "row",
          borderRadius: theme.radii.strip,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.input,
          overflow: "hidden",
        }}
      >
        {tiles.map(([v, k, ok], i) => (
          <View
            key={k}
            style={{
              flex: 1,
              paddingStart: 12,
              paddingEnd: 8,
              paddingTop: 11,
              paddingBottom: 10,
              borderEndWidth: i < tiles.length - 1 ? 1 : 0,
              borderEndColor: theme.colors.line2,
            }}
          >
            <Text face="display" weight={700} size={21} tone={ok ? "green" : "text"}>
              {v}
            </Text>
            <Text size={11} tone="muted" lineHeight={14}>
              {k}
            </Text>
          </View>
        ))}
      </View>
      <View
        accessibilityLabel={t("barsAria")}
        style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, height: 62 }}
      >
        {week.days.map((d, i) => (
          <View
            key={d.date}
            style={{
              flex: 1,
              height: "100%",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 5,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
              <View
                style={{
                  width: 9,
                  height: barHeight(d.filed, top),
                  borderTopLeftRadius: theme.radii.bar,
                  borderTopRightRadius: theme.radii.bar,
                  backgroundColor: theme.colors.lineHi,
                }}
              />
              <View
                style={{
                  width: 9,
                  height: barHeight(d.resolved, top),
                  borderTopLeftRadius: theme.radii.bar,
                  borderTopRightRadius: theme.radii.bar,
                  backgroundColor: theme.colors.green,
                }}
              />
            </View>
            <Text
              face="mono"
              size={10.5}
              weight={i === last ? 700 : 500}
              tone={i === last ? "text" : "faint"}
            >
              {format
                .dateTime(new Date(`${d.date}T12:00:00Z`), { weekday: "narrow" })
                .toUpperCase()}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: theme.radii.bar,
              backgroundColor: theme.colors.lineHi,
            }}
          />
          <Text size={11.5} tone="faint">
            {t("legendFiled")}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: theme.radii.bar,
              backgroundColor: theme.colors.green,
            }}
          />
          <Text size={11.5} tone="faint">
            {t("legendResolved")}
          </Text>
        </View>
      </View>
    </Section>
  );
}

/* ---------------------------------------------------------------- footer */

/**
 * The footer line (website LitigesSide's FooterLinks): "Comment on vérifie" (the app's own page of
 * the landing section), the fact pages ("Aide" follows `helpHref`) and the copyright line.
 */
export function FooterLinks() {
  return (
    <View style={{ paddingTop: 4 }} testID="home-footer">
      {/* the drawing's footer: Comment on vérifie · Règles des litiges · Confidentialité · Aide */}
      <FactLinks withHow withCopy />
    </View>
  );
}
