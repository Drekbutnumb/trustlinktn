import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Rect } from "react-native-svg";

import { Button, Card, SwitchRow, Text } from "@/components/ui";
import { useAppLocale, useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { dashboardHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { getAnalysis, getAudience, type Analysis, type Audience } from "../dashboard/api";
import { PERIODS } from "../dashboard/data";
import {
  analysisFigures,
  carrierAnswer,
  lossAnswer,
  nameOf,
  picturedAnswer,
  QUESTIONS,
  sellsAnswer,
  withAlpha,
  type BarRow,
  type Question,
} from "../logic";
import { BarLine, Figures, go, LoadState, Pills, Quiet, useLoad, useWidth } from "./parts";

const TINT = "stepBlue" as const;

/**
 * "Ma boutique › Analyse" (drawing dashboard-desktop, tab analysis; website AnalysisScreen): the
 * store's own figures as four answers (where money is lost, what sells, as pictured, the
 * carriers), orders per day against the period before and by hour; Audience: people, places,
 * governorates (under 5 people: "moins de 5"), hours, what people do. Numbers only, never who.
 */
export function AnalysisTab({ sub }: { sub: string | null }) {
  const t = useTranslations("dashboard.analysis");
  const [days, setDays] = useState<number>(30);
  // the drawn switch: the period before shows as a line over each day, only when asked
  const [compare, setCompare] = useState(false);
  return (
    <View style={{ gap: 14 }} testID="analysis-tab">
      <View accessibilityLabel={t("periodAria")}>
        <Pills
          options={PERIODS.map((d) => ({ id: String(d), label: t("days", { n: d }) }))}
          value={String(days)}
          onChange={(d) => setDays(Number(d))}
        />
      </View>
      {sub === "reach" ? (
        <Reach days={days} />
      ) : (
        <>
          <View style={{ gap: 2 }}>
            <SwitchRow label={t("compare")} value={compare} onChange={setCompare} />
            <Text size={12.5} tone="faint">
              {t("ownOnly")}
            </Text>
          </View>
          <Answers days={days} compare={compare} />
        </>
      )}
    </View>
  );
}

function Answers({ days, compare }: { days: number; compare: boolean }) {
  const a = useLoad((signal) => getAnalysis(days, signal), days);
  if (!a.data) return <LoadState failed={a.failed} onRetry={() => void a.reload()} blocks={4} />;
  return <AnswersBody a={a.data} compare={compare} />;
}

function Reach({ days }: { days: number }) {
  const a = useLoad((signal) => getAudience(days, signal), days);
  if (!a.data) return <LoadState failed={a.failed} onRetry={() => void a.reload()} blocks={4} />;
  return <ReachBody a={a.data} />;
}

function AnswersBody({ a, compare }: { a: Analysis; compare: boolean }) {
  const [open, setOpen] = useState<Question>("loss");
  return (
    <View style={{ gap: 14 }} testID="analysis-answers">
      <PerDay a={a} compare={compare} />
      <QuestionTiles a={a} open={open} onOpen={setOpen} />
      <Answer a={a} open={open} />
    </View>
  );
}

/* ---------------------------------------------------------------- per day */

function PerDay({ a, compare }: { a: Analysis; compare: boolean }) {
  const t = useTranslations("dashboard.analysis");
  const format = useFormatter();
  const theme = useTheme();
  const f = analysisFigures(a, compare);
  const days = a.days;
  const [w, onLayout] = useWidth();
  const n = Math.max(1, a.per_day.length);
  const gap = n > 40 ? 1 : 3;
  const barW = w ? Math.max(1, (w - gap * (n - 1)) / n) : 0;
  const H = 92;
  const { rtl } = useAppLocale();
  // day by day from the start side to today (mirrored in Arabic, as the labels under it)
  const slot = (i: number) => (rtl ? w - barW - i * (barW + gap) : i * (barW + gap));
  const [picked, setPicked] = useState<number | null>(null);
  const pickedDay = picked != null ? a.per_day[picked] : undefined;
  return (
    <Card testID="analysis-per-day">
      <View style={{ gap: 4 }}>
        <Text caps size={10.5} weight={600} tone="faint">
          {t("perDay")}
        </Text>
        <Text face="display" weight={700} size={21} lineHeight={26}>
          {t("perDaySay", { n: f.total, days })}{" "}
          {f.diff > 0
            ? t("more", { n: f.diff })
            : f.diff < 0
              ? t("less", { n: -f.diff })
              : t("same")}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 22, marginTop: 12 }}>
        {(
          [
            ["sent", a.losses.sent],
            ["returned", a.losses.returned],
          ] as const
        ).map(([k, v]) => (
          <View key={k}>
            <Text caps size={10.5} weight={600} tone="faint">
              {t(`kpi.${k}`)}
            </Text>
            <Text face="display" weight={700} size={21}>
              {v}
            </Text>
          </View>
        ))}
      </View>
      <View
        onLayout={onLayout}
        style={{ height: H, marginTop: 14 }}
        accessibilityRole="image"
        accessibilityLabel={t("perDaySay", { n: f.total, days })}
      >
        {w ? (
          <Svg width={w} height={H}>
            {a.per_day.map((d, i) => {
              const h = Math.max(3, (d.orders / f.most) * H);
              const x = slot(i);
              const last = i === a.per_day.length - 1;
              return (
                <Rect
                  key={d.day}
                  x={x}
                  y={H - h}
                  width={barW}
                  height={h}
                  rx={Math.min(3, barW / 2)}
                  fill={
                    picked === i
                      ? theme.colors.text
                      : last
                        ? theme.colors[TINT]
                        : theme.colors.lineHi
                  }
                />
              );
            })}
            {compare
              ? a.per_day.map((d, i) => (
                  <Rect
                    key={`p${d.day}`}
                    x={slot(i)}
                    y={H - (d.previous / f.most) * H - 1}
                    width={barW}
                    height={2}
                    fill={theme.colors.text}
                    opacity={0.55}
                  />
                ))
              : null}
          </Svg>
        ) : null}
        {/* one tap zone per day: its date and its orders below */}
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            start: 0,
            end: 0,
            flexDirection: "row",
          }}
        >
          {a.per_day.map((d, i) => (
            <Pressable
              key={d.day}
              accessibilityElementsHidden
              importantForAccessibility="no"
              onPress={() => setPicked(picked === i ? null : i)}
              style={{ flex: 1 }}
            />
          ))}
        </View>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 5, gap: 8 }}>
        <Text face="mono" size={10} tone="faint">
          {t("ago", { n: days })}
        </Text>
        {pickedDay ? (
          <Text face="mono" size={10.5} weight={700}>
            {`${format.dateTime(new Date(`${pickedDay.day}T12:00:00`), { day: "2-digit", month: "2-digit" })} · ${pickedDay.orders}`}
          </Text>
        ) : compare ? (
          <Text face="mono" size={10} tone="faint" numberOfLines={1} style={{ flexShrink: 1 }}>
            {t("previousLine")}
          </Text>
        ) : null}
        <Text face="mono" size={10} tone="faint">
          {t("today")}
        </Text>
      </View>

      <View
        style={{
          marginTop: 14,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
          paddingTop: 12,
          gap: 8,
        }}
      >
        <View style={{ gap: 3 }}>
          <Text caps size={10.5} weight={600} tone="faint">
            {t("hoursK")}
          </Text>
          {f.peak.orders ? (
            <Text size={13} tone="muted">
              {t("peak", { from: f.peak.hour, to: (f.peak.hour + 2) % 24 })}
            </Text>
          ) : null}
        </View>
        <HourStrip values={a.hours.map((h) => h.orders)} most={f.mostHour} label={t("hoursK")} />
      </View>
    </Card>
  );
}

/** The 24 hours as a strip of cells, the busier the more in the tab's colour. */
function HourStrip({ values, most, label }: { values: number[]; most: number; label: string }) {
  const theme = useTheme();
  return (
    <View accessibilityRole="image" accessibilityLabel={label} style={{ gap: 3 }}>
      <View style={{ flexDirection: "row", gap: 2 }}>
        {values.map((v, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 22,
              borderRadius: theme.radii.bar,
              backgroundColor: theme.colors.line2,
              overflow: "hidden",
            }}
          >
            {v ? (
              <View
                style={{
                  flex: 1,
                  backgroundColor: withAlpha(theme.colors[TINT], Math.max(0.12, v / most)),
                }}
              />
            ) : null}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 2 }}>
        {values.map((_, i) => (
          <Text key={i} face="mono" size={8.5} tone="faint" align="center" style={{ flex: 1 }}>
            {i % 3 === 0 ? i : ""}
          </Text>
        ))}
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- the four questions */

function QuestionTiles({
  a,
  open,
  onOpen,
}: {
  a: Analysis;
  open: Question;
  onOpen: (q: Question) => void;
}) {
  const t = useTranslations("dashboard.analysis");
  const locale = useLocale();
  const theme = useTheme();
  const f = analysisFigures(a, false);
  const tiles: Record<Question, { big: string; sub: string }> = {
    loss: { big: `${formatDinars(a.losses.fees_lost, locale)} ${t("dt")}`, sub: t("lossBig") },
    sells: { big: f.convert != null ? `${f.convert} %` : "—", sub: t("sellsBig") },
    pictured: {
      big: f.picAll ? t("outOf", { n: a.pictured.yes, all: f.picAll }) : "—",
      sub: t("picturedBig"),
    },
    carrier: {
      big: f.avgDays != null ? t("daysAvg", { n: f.avgDays }) : "—",
      sub: t("carrierBig"),
    },
  };
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t("questionsAria")}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}
    >
      {QUESTIONS.map((q, i) => {
        const on = q === open;
        return (
          <Pressable
            key={q}
            accessibilityRole="tab"
            aria-selected={on}
            onPress={() => onOpen(q)}
            testID={`question-${q}`}
            style={({ pressed }) => ({
              flexBasis: "47%",
              flexGrow: 1,
              minHeight: 132,
              padding: 12,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: on
                ? theme.colors[TINT]
                : pressed
                  ? theme.colors.lineHi
                  : theme.colors.line,
              backgroundColor: on ? theme.colors.panel2 : theme.colors.panel,
              borderBottomWidth: on ? 3 : 1,
              gap: 3,
            })}
          >
            <Text face="mono" size={11} weight={700} tone={TINT}>
              {String(i + 1).padStart(2, "0")}
            </Text>
            <Text size={13.5} weight={700} lineHeight={17}>
              {t(`q.${q}`)}
            </Text>
            <View style={{ flex: 1 }} />
            <Text face="display" weight={700} size={20} numberOfLines={1} adjustsFontSizeToFit>
              {tiles[q].big}
            </Text>
            <Text size={11.5} tone="muted">
              {tiles[q].sub}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type Action = { href: string; label: string; primary: boolean };
type Group = { label: string; rows: { k: string; v: string; bar: number; note?: string }[] };

function Answer({ a, open }: { a: Analysis; open: Question }) {
  const t = useTranslations("dashboard.analysis");
  const locale = useLocale();
  const theme = useTheme();
  const f = analysisFigures(a, false);
  const words = (r: BarRow) => ({
    k: r.k,
    v:
      typeof r.v === "string"
        ? r.v
        : t(r.v.key as "outOf", r.v.values as { n: number; all: number }),
    bar: r.bar,
    note: r.note ? t(r.note.key as "oneIn", r.note.values as { n: number }) : undefined,
  });

  let answer: {
    big: string;
    say: string;
    todo: string;
    acts: Action[];
    groups: Group[];
    extra?: ReactNode;
  };
  if (open === "loss") {
    const l = lossAnswer(a, locale);
    answer = {
      big: t("lossTitle", { returned: a.losses.returned, sent: a.losses.sent }),
      say: t("lossSay2", { fees: formatDinars(a.losses.fees_lost, locale) }),
      todo: l.ruleOn
        ? t("lossTodoOn")
        : l.worst
          ? t("lossTodo", { gov: l.worst.name, n: l.worst.n })
          : t("lossTodoNone"),
      acts: [
        {
          href: `${dashboardHref("settings")}?sub=rules`,
          label: l.ruleOn ? t("ruleOn") : t("ruleOff"),
          primary: !l.ruleOn,
        },
      ],
      groups: [
        { label: t("byGov"), rows: l.byGov.map(words) },
        {
          label: t("whyK"),
          rows: l.reasons.map((r) => ({
            k: t.has(`reasons.${r.code}` as never) ? t(`reasons.${r.code}` as never) : r.code,
            v: String(r.n),
            bar: r.bar,
          })),
        },
      ],
      extra: l.dots ? (
        <Dots
          total={l.dots}
          back={l.backDots}
          label={t("lossTitle", { returned: a.losses.returned, sent: a.losses.sent })}
        />
      ) : null,
    };
  } else if (open === "sells") {
    const s = sellsAnswer(a);
    answer = {
      big: s.best ? t("sellsTitle", { name: s.best }) : t("sellsNone"),
      say: t("sellsSay"),
      todo: t("sellsTodo"),
      acts: [
        { href: `${dashboardHref("market")}?sub=price`, label: t("seePrices"), primary: true },
      ],
      groups: [
        { label: t("viewsK"), rows: s.views.map(words) },
        { label: t("savesK"), rows: s.saves.map(words) },
      ],
    };
  } else if (open === "pictured") {
    answer = {
      big: f.picAll
        ? t("picturedTitle", { yes: a.pictured.yes, all: f.picAll })
        : t("picturedNone"),
      say: t("picturedNote"),
      todo: t("picturedTodo"),
      acts: [{ href: dashboardHref("products"), label: t("seeProducts"), primary: true }],
      groups: [{ label: t("picturedK"), rows: picturedAnswer(a).map(words) }],
    };
  } else {
    answer = {
      big: f.avgDays != null ? t("carrierTitle", { n: f.avgDays }) : t("carrierNone"),
      say: t("carrierSay", { n: f.parcels }),
      todo: t("carrierTodo"),
      acts: [
        { href: `${dashboardHref("delivery")}?sub=cash`, label: t("seeCash"), primary: true },
        {
          href: `${dashboardHref("delivery")}?sub=carriers`,
          label: t("compareCarriers"),
          primary: false,
        },
      ],
      groups: carrierAnswer(a).map((c) => ({
        label: t("carrierGroup", { name: c.name }),
        rows: [
          { k: t("parcelsK"), v: String(c.parcels), bar: 100 },
          {
            k: t("returnedK"),
            v: c.returnedPct != null ? `${c.returnedPct} %` : "—",
            bar: c.returnedBar,
          },
          { k: t("delayK"), v: c.days != null ? t("daysAvg", { n: c.days }) : "—", bar: c.daysBar },
        ],
      })),
    };
  }

  return (
    <Card testID={`answer-${open}`} accessibilityRole="summary">
      <View style={{ gap: 8 }}>
        <Text caps size={10.5} weight={600} tone={TINT}>
          {t("answerK", { n: QUESTIONS.indexOf(open) + 1 })}
        </Text>
        <Text face="display" weight={700} size={22} lineHeight={27}>
          {answer.big}
        </Text>
        <Text size={14} tone="muted">
          {answer.say}
        </Text>
        {answer.extra}
        <View
          style={{
            marginTop: 6,
            padding: 12,
            gap: 8,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.line2,
            backgroundColor: theme.colors.input,
          }}
        >
          <Text caps size={10.5} weight={600} tone="faint">
            {t("todoK")}
          </Text>
          <Text size={14}>{answer.todo}</Text>
          <View style={{ gap: 8 }}>
            {answer.acts.map((x) => (
              <Button
                key={x.href}
                label={x.label}
                variant={x.primary ? "primary" : "secondary"}
                iconEnd="chevronRight"
                block
                onPress={() => go(x.href)}
              />
            ))}
          </View>
        </View>
        {answer.groups.map((g) => (
          <View key={g.label} style={{ marginTop: 8 }}>
            <Text caps size={10.5} weight={600} tone="faint">
              {g.label}
            </Text>
            {g.rows.length ? (
              g.rows.map((r, i) => (
                <BarLine
                  key={`${r.k}-${i}`}
                  k={r.k}
                  v={r.v}
                  bar={r.bar}
                  note={r.note}
                  tint={TINT}
                />
              ))
            ) : (
              <Text size={13.5} tone="muted" style={{ paddingVertical: 7 }}>
                —
              </Text>
            )}
          </View>
        ))}
      </View>
    </Card>
  );
}

/** One dot per parcel sent (at most 120), the ones that came back in colour, last. */
function Dots({ total, back, label }: { total: number; back: number; label: string }) {
  const t = useTranslations("dashboard.analysis");
  const theme = useTheme();
  return (
    <View style={{ gap: 6, marginTop: 6 }}>
      <View
        accessibilityRole="image"
        accessibilityLabel={label}
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}
      >
        {Array.from({ length: total }, (_, i) => (
          <View
            key={i}
            style={{
              width: 9,
              height: 9,
              borderRadius: 5,
              backgroundColor: i >= total - back ? theme.colors.warnText : theme.colors.lineHi,
            }}
          />
        ))}
      </View>
      <Text size={12.5} tone="muted">
        {t.rich("dotsNote", {
          warn: (c) => (
            <Text size={12.5} weight={700} tone="warnText">
              {c}
            </Text>
          ),
        })}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- Audience */

function ReachBody({ a }: { a: Audience }) {
  const t = useTranslations("dashboard.analysis.reach");
  const locale = useLocale();
  const theme = useTheme();
  const kpis = [
    { k: "people", v: a.people, d: a.deltas.people, pct: true },
    { k: "views", v: a.views, d: a.deltas.views, pct: true },
    { k: "interactions", v: a.interactions, d: a.deltas.interactions, pct: true },
    { k: "followers", v: a.followers, d: a.deltas.followers, pct: false },
  ] as const;
  const mostHour = Math.max(1, ...a.hours.map((h) => h.views));
  const row = {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    gap: 10,
    minHeight: 40,
    alignItems: "center" as const,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.line2,
  };
  return (
    <View style={{ gap: 14 }} testID="analysis-reach">
      <Text size={13.5} tone="muted">
        {t("never")}
      </Text>
      <Figures
        items={kpis.map((x) => ({
          k: t(`kpi.${x.k}`),
          v: String(x.v),
          sub:
            x.d != null ? (
              <Text size={12.5} weight={700} tone={x.d >= 0 ? "green" : "warnText"}>
                {x.d >= 0 ? "+ " : "− "}
                {Math.abs(x.d)}
                {x.pct ? " %" : ""}
              </Text>
            ) : undefined,
        }))}
      />

      <Card>
        <Text caps size={10.5} tone="muted">
          {t("placesK")}
        </Text>
        <Text size={12.5} tone="muted" style={{ marginTop: 3 }}>
          {t("placesNote")}
        </Text>
        <View style={{ marginTop: 6 }}>
          {a.places.map((p) => (
            <View
              key={p.place}
              style={{
                paddingVertical: 9,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.line2,
                gap: 4,
              }}
            >
              <Text size={14} weight={600}>
                {t.has(`places.${p.place}` as never) ? t(`places.${p.place}` as never) : p.place}
              </Text>
              <View style={{ flexDirection: "row", gap: 14 }}>
                {(
                  [
                    ["views", p.under_five ? "—" : String(p.views ?? 0)],
                    ["opens", p.under_five ? "—" : String(p.opens ?? 0)],
                    ["people", p.under_five ? t("underFive") : String(p.people ?? 0)],
                  ] as const
                ).map(([k, v]) => (
                  <Text key={k} size={12.5} tone="muted">
                    {t(`col.${k}`)}{" "}
                    <Text face="mono" size={12.5} weight={700}>
                      {v}
                    </Text>
                  </Text>
                ))}
              </View>
            </View>
          ))}
        </View>
      </Card>

      <Card>
        <Text caps size={10.5} tone="muted">
          {t("govK")}
        </Text>
        <View style={{ marginTop: 4 }}>
          {a.governorates.map((g) => (
            <View key={g.code} style={row}>
              <Text size={14}>{nameOf(g.name, locale)}</Text>
              <Text face="mono" size={13.5} weight={700}>
                {g.under_five ? t("underFive") : String(g.people ?? 0)}
              </Text>
            </View>
          ))}
        </View>
        <Text size={12.5} tone="muted" style={{ marginTop: 8 }}>
          {t("govNote")}
        </Text>
      </Card>

      <Card>
        <Text caps size={10.5} tone="muted">
          {t("hoursK")}
        </Text>
        <HoursBars values={a.hours.map((h) => h.views)} most={mostHour} label={t("hoursK")} />
      </Card>

      <Card>
        <Text caps size={10.5} tone="muted">
          {t("actionsK")}
        </Text>
        <View style={{ marginTop: 4 }}>
          {a.actions.map((x) => (
            <View key={x.kind} style={row}>
              <Text size={14}>
                {t.has(`actions.${x.kind}` as never) ? t(`actions.${x.kind}` as never) : x.kind}
              </Text>
              <Text face="mono" size={13.5} weight={700}>
                {x.n}
              </Text>
            </View>
          ))}
        </View>
        <Text caps size={10.5} tone="muted" style={{ marginTop: 14 }}>
          {t("postsK", { n: a.posts.length })}
        </Text>
        {a.posts.length ? (
          a.posts.map((p) => (
            <View
              key={p.post_id}
              style={{
                paddingVertical: 9,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.line2,
                gap: 2,
              }}
            >
              <Text size={14} numberOfLines={2}>
                {p.title}
              </Text>
              <Text size={12.5} tone="muted">
                {t("postLine", { views: p.views, reactions: p.reactions, comments: p.comments })}
              </Text>
            </View>
          ))
        ) : (
          <Quiet>—</Quiet>
        )}
      </Card>
    </View>
  );
}

/** "Quand on vous regarde": a bar per hour (react-native-svg, the tab's colour). */
function HoursBars({ values, most, label }: { values: number[]; most: number; label: string }) {
  const theme = useTheme();
  const [w, onLayout] = useWidth();
  const H = 90;
  const n = Math.max(1, values.length);
  const gap = 2;
  const barW = w ? Math.max(1, (w - gap * (n - 1)) / n) : 0;
  const { rtl } = useAppLocale();
  const slot = (i: number) => (rtl ? w - barW - i * (barW + gap) : i * (barW + gap));
  return (
    <View style={{ marginTop: 12, gap: 3 }}>
      <View
        onLayout={onLayout}
        style={{ height: H }}
        accessibilityRole="image"
        accessibilityLabel={label}
      >
        {w ? (
          <Svg width={w} height={H}>
            {values.map((v, i) => {
              const h = (v / most) * H;
              return h > 0 ? (
                <Rect
                  key={i}
                  x={slot(i)}
                  y={H - h}
                  width={barW}
                  height={h}
                  rx={Math.min(2, barW / 2)}
                  fill={theme.colors[TINT]}
                />
              ) : null;
            })}
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: 2 }}>
        {values.map((_, i) => (
          <Text key={i} face="mono" size={8.5} tone="faint" align="center" style={{ flex: 1 }}>
            {i % 3 === 0 ? i : ""}
          </Text>
        ))}
      </View>
    </View>
  );
}
