import { useState, type ReactNode } from "react";
import { LayoutAnimation, Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Seal } from "@/components/brand";
import { DashedLine, Icon, Text } from "@/components/ui";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { num, obj, picturedShown, starsFill, str, type Any } from "../logic";
import { WHYS } from "../store/data";
import { monthBars, replyFill, replySpeed } from "../store/rules";
import { StarsFill } from "./bits";

/** The strength of each line of the 5…1 spread. */
const SPREAD = ["5", "4", "3", "2", "1"] as const;
const SPREAD_OPACITY = [1, 0.6, 0.38, 0.24, 0.14];

/**
 * "Fiche de faits" (drawing store-desktop `.sp-rec`), on the phone: a record kept by TrustLinkTN,
 * never by the store, a ticket notched on both sides. The evidence state beside a turning seal,
 * then one small instrument per number in two columns (orders by month, "comme sur la photo",
 * reply time, buyers' rating). Never the trust score.
 */
export function FactsRecord({
  facts,
  tint,
  tintText,
}: {
  facts: Any;
  tint: keyof ThemeColors;
  tintText: keyof ThemeColors;
}) {
  const t = useTranslations("store.facts");
  const tiers = useTranslations("tiers");
  const format = useFormatter();
  const theme = useTheme();
  const [why, setWhy] = useState(false);
  const orders = obj(facts.orders);
  const pictured = obj(facts.as_pictured);
  const ratings = obj(facts.ratings);
  const spread = obj(ratings.spread);
  const disputes = obj(facts.disputes);
  const state = str(facts.evidence_state);
  const bars = monthBars((orders.by_month as { month: string; n: number }[] | undefined) ?? []);
  // fewer answers than the setting (`min_answers`): the two counts ("1 sur 2"), never a score
  const { ten, raw, boxes, filled } = picturedShown(pictured);
  const reply = facts.reply_hours == null ? null : Math.max(1, Math.round(num(facts.reply_hours)));
  const speed = replySpeed(facts.reply_hours as number | null | undefined);
  const avg = num(ratings.average);
  const since = str(facts.since);
  const stateLabel =
    state && tiers.has(`${state}.label` as never)
      ? tiers(`${state}.label` as never)
      : t("noEvidence");

  const notch = (side: "start" | "end") => (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 54,
        ...(side === "start" ? { start: -9 } : { end: -9 }),
        zIndex: 2,
        width: 16,
        height: 16,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.bg,
      }}
    />
  );

  return (
    <View
      testID="store-facts"
      accessibilityLabel={t("k")}
      style={{
        overflow: "hidden",
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.panel,
      }}
    >
      {notch("start")}
      {notch("end")}
      {/* the head: label, who keeps it, its number */}
      <View
        style={{
          backgroundColor: theme.colors.input,
          paddingHorizontal: 16,
          paddingTop: 11,
          paddingBottom: 9,
          gap: 4,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text caps weight={600} tone={tintText} accessibilityRole="header">
            {t("k")}
          </Text>
          <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              height: 22,
              paddingHorizontal: 7,
              borderRadius: theme.radii.xs,
              borderWidth: 1,
              borderColor: theme.colors.line,
            }}
          >
            <Icon name="padlock" size={11} tone="faint" strokeWidth={2.4} />
            <Text face="mono" size={9.5} weight={700} tone="faint">
              {t("keptBy")}
            </Text>
          </View>
        </View>
        <Text face="mono" size={11} tone="faint">
          {str(facts.record_number) ? `N° ${str(facts.record_number)} · ` : ""}
          {t("upToDate")}
        </Text>
      </View>
      <DashedLine />

      {/* the evidence state, stamped */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          padding: 14,
          overflow: "hidden",
        }}
      >
        <Rings />
        <Seal size={84} text={t("sealText")} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text caps tone="faint" weight={600}>
            {t("evidence")}
          </Text>
          <Text face="display" weight={700} size={19} lineHeight={23} testID="store-evidence-state">
            {stateLabel}
          </Text>
          <Text size={12.5} tone="muted">
            {t("disputesLine", { n: num(disputes.public) })}
            {num(disputes.public)
              ? `, ${t("disputesAnswered", { n: num(disputes.answered) })}`
              : ""}
          </Text>
        </View>
      </View>
      <DashedLine weight={1} />

      {/* four instruments, two by two */}
      <View style={{ flexDirection: "row" }}>
        <Cell k={t("orders")}>
          <Value v={String(num(orders.finished_total))} small={t("finished")} />
          <View style={VIZ}>
            {bars.map((b, i) => (
              <View
                key={b.month}
                style={{
                  flex: 1,
                  maxWidth: 12,
                  height: `${Math.max(12, Math.round(b.h * 100))}%`,
                  borderTopLeftRadius: 3,
                  borderTopRightRadius: 3,
                  borderBottomLeftRadius: 1,
                  borderBottomRightRadius: 1,
                  backgroundColor: i === bars.length - 1 ? theme.colors[tint] : theme.colors.lineHi,
                }}
              />
            ))}
          </View>
          <Sub>
            {since
              ? t("byMonthSince", {
                  date: format.dateTime(new Date(since), { month: "long", year: "numeric" }),
                })
              : t("byMonth")}
          </Sub>
        </Cell>
        <DashedLine vertical weight={1} />
        <Cell k={t("asPictured")}>
          <Value
            v={raw ? String(raw.yes) : ten != null ? String(ten) : "—"}
            small={raw ? t("outOfN", { n: raw.answered }) : ten != null ? t("outOf10") : undefined}
            testID="store-as-pictured"
          />
          <View style={[VIZ, { gap: 3 }]}>
            {Array.from({ length: boxes }, (_, i) => {
              const on = (ten != null || raw != null) && i < filled;
              return (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    maxWidth: 13,
                    height: 17,
                    borderRadius: 3,
                    borderWidth: 1.5,
                    borderStyle: on ? "solid" : "dashed",
                    borderColor: on ? theme.colors.green : theme.colors.lineHi,
                    backgroundColor: on ? theme.colors.greenBg : "transparent",
                  }}
                />
              );
            })}
          </View>
          <Sub>{t("answered", { n: num(pictured.answered) })}</Sub>
        </Cell>
      </View>
      <DashedLine weight={1} />
      <View style={{ flexDirection: "row" }}>
        <Cell k={t("reply")}>
          <Value v={reply ? `~${reply} h` : "—"} />
          <View style={[VIZ, { alignItems: "flex-end" }]}>
            <Svg width={66} height={36} viewBox="0 0 84 46" fill="none">
              <Path
                d="M8 42A34 34 0 0 1 76 42"
                stroke={theme.colors.lineHi}
                strokeWidth={6}
                strokeLinecap="round"
              />
              <Path
                d="M8 42A34 34 0 0 1 76 42"
                stroke={theme.colors.green}
                strokeWidth={6}
                strokeLinecap="round"
                strokeDasharray={`${(replyFill(facts.reply_hours as number | null) * 106.8).toFixed(1)} 107`}
              />
            </Svg>
            {speed ? (
              <Text face="mono" size={10} tone="faint" style={{ marginStart: 8, marginBottom: 2 }}>
                {t(`speed.${speed}`)}
              </Text>
            ) : null}
          </View>
          <Sub>
            {num(facts.delivery_days_median) > 0
              ? t("deliveredIn", { n: Math.round(num(facts.delivery_days_median)) })
              : t("replySub")}
          </Sub>
        </Cell>
        <DashedLine vertical weight={1} />
        <Cell k={t("ratings")}>
          <Value
            v={avg ? format.number(avg, { maximumFractionDigits: 1 }) : "—"}
            small={avg ? t("outOf5") : undefined}
          />
          <View
            style={[
              VIZ,
              {
                flexDirection: "column",
                alignItems: "stretch",
                justifyContent: "flex-end",
                gap: 7,
              },
            ]}
          >
            <StarsFill fill={starsFill(avg)} size={14} />
            <View
              style={{
                flexDirection: "row",
                height: 6,
                gap: 2,
                overflow: "hidden",
                borderRadius: 3,
              }}
            >
              {SPREAD.map((k, i) => (
                <View
                  key={k}
                  style={{
                    flex: Math.max(num(spread[k]), 0.6),
                    backgroundColor: theme.colors.text,
                    opacity: SPREAD_OPACITY[i],
                  }}
                />
              ))}
            </View>
          </View>
          <Sub>{t("reviews", { n: num(ratings.count) })}</Sub>
        </Cell>
      </View>

      {/* nobody edits it; where the numbers come from */}
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
          backgroundColor: theme.colors.input,
          paddingHorizontal: 16,
          paddingVertical: 10,
          gap: 8,
        }}
      >
        <Text size={12.5} tone="muted">
          {t("cannotEdit")}
        </Text>
        <Pressable
          accessibilityRole="button"
          aria-expanded={why}
          onPress={() => {
            if (!theme.reducedMotion)
              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            setWhy((w) => !w);
          }}
          hitSlop={10}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 32 }}
        >
          <Text size={13.5} weight={700}>
            {t("why")}
          </Text>
          <View style={{ transform: [{ rotate: why ? "180deg" : "0deg" }] }}>
            <Icon name="chevronDown" size={14} />
          </View>
        </Pressable>
        {why ? (
          <View style={{ gap: 12, paddingTop: 4 }}>
            {WHYS.map((k) => (
              <View key={k} style={{ gap: 2 }}>
                <Text size={13} weight={700}>
                  {t(`whys.${k}.k`)}
                </Text>
                <Text size={12.5} tone="muted">
                  {t(`whys.${k}.v`)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** The drawing's instrument row (`.sp-rviz`). */
const VIZ = {
  marginTop: 10,
  height: 34,
  flexDirection: "row" as const,
  alignItems: "flex-end" as const,
  gap: 3,
};

function Cell({ k, children }: { k: string; children: ReactNode }) {
  return (
    <View
      style={{ flex: 1, minWidth: 0, paddingHorizontal: 14, paddingTop: 13, paddingBottom: 12 }}
    >
      <Text caps tone="faint" weight={600} numberOfLines={1}>
        {k}
      </Text>
      {children}
    </View>
  );
}

function Value({ v, small, testID }: { v: string; small?: string; testID?: string }) {
  return (
    <Text
      testID={testID}
      face="display"
      weight={700}
      size={25}
      lineHeight={30}
      style={{ marginTop: 6 }}
      numberOfLines={1}
    >
      {v}
      {small ? (
        <Text size={12.5} weight={600} tone="muted">
          {` ${small}`}
        </Text>
      ) : null}
    </Text>
  );
}

function Sub({ children }: { children: ReactNode }) {
  return (
    <Text size={11.5} tone="muted" style={{ marginTop: 8 }}>
      {children}
    </Text>
  );
}

/** The faint rings behind the seal (drawing `.sp-sealcell::before`). */
function Rings() {
  const theme = useTheme();
  const { rtl } = useAppLocale();
  return (
    <Svg
      pointerEvents="none"
      width={260}
      height={140}
      style={{ position: "absolute", start: 0, top: -14 }}
    >
      {Array.from({ length: 16 }, (_, i) => (
        <Circle
          key={i}
          cx={rtl ? 204 : 56}
          cy={70}
          r={8 * (i + 1)}
          fill="none"
          stroke={theme.colors.green}
          strokeWidth={1}
          opacity={Math.max(0, 0.2 - i * 0.012)}
        />
      ))}
    </Svg>
  );
}
