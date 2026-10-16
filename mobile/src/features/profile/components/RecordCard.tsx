import { useState, type ReactNode } from "react";
import { LayoutAnimation, Platform, Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Seal } from "@/components/brand";
import { DashedLine, Icon, Text } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  noteKey,
  recordFigures,
  serialOf,
  tintTextToken,
  tintTokens,
  watermarkLines,
  type LooseRecord,
} from "../phone";
import type { Record_ } from "../web/api";
import { WHYS, type Eye, type Tint } from "../web/data";

const SEAL = 92;
/** The dial's half circle (radius 34): its length, for the dash that fills it. */
const ARC = Math.PI * 34;

/**
 * "Fiche de fiabilité" (drawing profile-desktop), as record cards on the phone: the ticket's head
 * with its two notches, the round seal and the account's state, then four cells (orders, finished,
 * said "received" in, reports). Seen by her, and by a store only inside a confirmed order with her:
 * then watermarked with the store, the order and the time, and logged. Never public.
 */
export function RecordCard({
  record,
  eye,
  isMe,
  watermark,
  tint,
}: {
  record: Record_;
  eye: Eye;
  isMe: boolean;
  watermark: string | null;
  tint: Tint;
}) {
  const t = useTranslations("profile.record");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const [why, setWhy] = useState(false);
  const [now] = useState(() => new Date());
  const r = record as LooseRecord;
  const f = recordFigures(r);
  const serial = serialOf(r, now);
  const stx = tintTextToken(tint, theme.mode);
  const deep = theme.colors[tintTokens(tint).deep];
  const stateSub = t(f.reviewed ? "stateReports" : "stateClean", { n: f.reviewed });

  return (
    <View
      testID="record"
      accessibilityLabel={t("k")}
      style={{
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        borderRadius: theme.radii.xl,
        backgroundColor: theme.colors.panel,
        overflow: "hidden",
      }}
    >
      {/* the ticket's head */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          height: 42,
          paddingHorizontal: 16,
          backgroundColor: theme.colors.input,
        }}
      >
        <Text caps size={10.5} weight={700} tone={stx}>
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
          <Icon name="padlock" size={11} tone="faint" />
          <Text face="mono" size={9.5} weight={700} tone="faint">
            {t("keptBy")}
          </Text>
        </View>
      </View>
      <DashedLine />
      <Notch side="start" />
      <Notch side="end" />

      {/* the seal and the account's state */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingVertical: 14,
          paddingStart: 14,
          paddingEnd: 14,
          overflow: "hidden",
        }}
      >
        <Guilloche rtl={rtl} />
        {f.ok ? <Seal size={SEAL} text={t("sealText")} /> : <SealOff size={52} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text caps size={10.5} weight={700} tone="faint">
            {t("state")}
          </Text>
          <Text face="display" weight={700} size={20} style={{ marginTop: 5 }}>
            {t(f.ok ? "stateOk" : "stateLimited")}
          </Text>
          <Text size={12} tone="muted" style={{ marginTop: 4 }}>
            {f.emailConfirmed ? `${t("stateEmail")} · ${stateSub}` : stateSub}
          </Text>
          {serial ? (
            <Text face="mono" size={10.5} tone="faint" style={{ marginTop: 6 }}>
              {serial.key === "serialOn"
                ? t("serialOn", { n: serial.n, date: serial.date! })
                : t("serial", { n: serial.n })}
            </Text>
          ) : null}
        </View>
      </View>

      {/* four cells, two by two */}
      <DashedLine />
      <View style={{ flexDirection: "row" }}>
        <Cell k={t("orders")} sub={t("ordersSub", { n: f.placed })}>
          <Big n={f.confirmed} unit={t("ordersUnit")} />
          <Viz>
            {f.bars.map((m, i) => (
              <View
                key={m.month}
                style={{
                  flex: 1,
                  maxWidth: 16,
                  height: `${m.pct}%`,
                  borderTopStartRadius: theme.radii.bar,
                  borderTopEndRadius: theme.radii.bar,
                  borderBottomStartRadius: 1,
                  borderBottomEndRadius: 1,
                  backgroundColor: i === f.bars.length - 1 ? deep : theme.colors.lineHi,
                }}
              />
            ))}
          </Viz>
        </Cell>
        <DashedLine vertical />
        <Cell
          k={t("finished")}
          sub={`${t("inProgress", { n: f.inProgress })} · ${t("finishedSub", { n: f.problems })}`}
        >
          <Big n={f.finished} unit={t("finishedUnit")} />
          <Viz gap={4}>
            {f.squares.map((on, i) => (
              <View
                key={i}
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 4,
                  borderWidth: 1.5,
                  borderStyle: on ? "solid" : "dashed",
                  borderColor: on ? theme.colors.green : theme.colors.lineHi,
                  backgroundColor: on ? theme.colors.greenBg : "transparent",
                }}
              />
            ))}
          </Viz>
        </Cell>
      </View>
      <DashedLine />
      <View style={{ flexDirection: "row" }}>
        <Cell k={t("saidReceived")} sub={t("saidReceivedSub")}>
          <Value>{f.said ? t(f.said.unit === "h" ? "hours" : "days", { n: f.said.n }) : "—"}</Value>
          <Viz>
            <Svg width={74} height={40} viewBox="0 0 84 46" fill="none">
              <Path
                d="M8 42A34 34 0 0 1 76 42"
                stroke={theme.colors.lineHi}
                strokeWidth={6}
                strokeLinecap="round"
              />
              {f.fill > 0 ? (
                <Path
                  d="M8 42A34 34 0 0 1 76 42"
                  stroke={theme.colors.green}
                  strokeWidth={6}
                  strokeLinecap="round"
                  strokeDasharray={`${Math.round(f.fill * ARC)} ${Math.ceil(ARC) + 10}`}
                />
              ) : null}
            </Svg>
            <Text face="mono" size={10} tone="faint" style={{ marginStart: 8, marginBottom: 2 }}>
              {t("fast")}
            </Text>
          </Viz>
        </Cell>
        <DashedLine vertical />
        <Cell k={t("reports")} sub={t("reportsSub")}>
          <Value>{f.reviewed ? String(f.reviewed) : t("none")}</Value>
          <Viz>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  borderWidth: f.reviewed ? 1.5 : 0,
                  borderColor: theme.colors.lineHi,
                  backgroundColor: f.reviewed ? "transparent" : theme.colors.green,
                }}
              />
              <Text size={11.5} tone="muted" numberOfLines={1}>
                {t("reportsAgainst", { n: f.reviewed })}
              </Text>
            </View>
          </Viz>
        </Cell>
      </View>

      {/* who sees it, and where the numbers come from */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingStart: 16,
          paddingEnd: 6,
          paddingVertical: 4,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
          backgroundColor: theme.colors.input,
        }}
      >
        <Icon name="eye" size={14} tone="muted" />
        <Text size={12.5} tone="muted" style={{ flex: 1, paddingVertical: 8 }}>
          {t(noteKey(eye, isMe))}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        aria-expanded={why}
        onPress={() => {
          if (Platform.OS !== "web" && !theme.reducedMotion) LayoutAnimation.easeInEaseOut();
          setWhy((w) => !w);
        }}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 44,
          paddingHorizontal: 16,
          backgroundColor: pressed ? theme.colors.panel2 : theme.colors.input,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
        })}
      >
        <Icon name="info" size={14} tone="text" />
        <Text size={13} weight={700} style={{ flex: 1 }}>
          {t("why")}
        </Text>
        <Icon name="chevronDown" size={15} tone="muted" />
      </Pressable>
      {why ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 14, gap: 12 }}>
          <DashedLine />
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

      {watermark ? <Watermark text={watermark} /> : null}
    </View>
  );
}

/** The ticket's two notches on the line under its head (half circles cut into the card). */
function Notch({ side }: { side: "start" | "end" }) {
  const t = useTheme();
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 34,
        ...(side === "start" ? { start: -9 } : { end: -9 }),
        width: 16,
        height: 16,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        backgroundColor: t.colors.bg,
        zIndex: 3,
      }}
    />
  );
}

/** The seal's guilloche: rings around the seal, fading towards the text. */
function Guilloche({ rtl }: { rtl: boolean }) {
  const t = useTheme();
  const cx = 14 + SEAL / 2;
  const rings = Array.from({ length: 18 }, (_, i) => (i + 1) * 8);
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        start: 0,
        width: 240,
        transform: rtl ? [{ scaleX: -1 }] : undefined,
      }}
    >
      <Svg width={240} height="100%">
        {rings.map((r) => (
          <Circle
            key={r}
            cx={cx}
            cy="50%"
            r={r}
            fill="none"
            stroke={t.colors.green}
            strokeWidth={1}
            strokeOpacity={Math.max(0, 0.22 * (1 - r / 150))}
          />
        ))}
      </Svg>
    </View>
  );
}

/** "Chic Store · commande #CS-1048 · … · consultation enregistrée", across the record. */
function Watermark({ text }: { text: string }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        start: 0,
        end: 0,
        overflow: "hidden",
        zIndex: 4,
      }}
    >
      {watermarkLines(text).map((l) => (
        <Text
          key={l.top}
          face="mono"
          weight={500}
          size={11}
          numberOfLines={1}
          ellipsizeMode="clip"
          style={{
            position: "absolute",
            top: `${l.top}%`,
            start: "-10%",
            width: "120%",
            letterSpacing: 3.7,
            opacity: 0.07,
            transform: [{ rotate: "-9deg" }],
          }}
        >
          {l.text}
        </Text>
      ))}
    </View>
  );
}

function Cell({ k, sub, children }: { k: string; sub: string; children: ReactNode }) {
  return (
    <View
      style={{ flex: 1, minWidth: 0, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 13 }}
    >
      <Text caps size={10.5} weight={700} tone="faint" numberOfLines={1}>
        {k}
      </Text>
      {children}
      <Text size={12} tone="muted" style={{ marginTop: 8 }}>
        {sub}
      </Text>
    </View>
  );
}

function Viz({ children, gap = 3 }: { children: ReactNode; gap?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        marginTop: 10,
        height: 34,
        flexDirection: "row",
        alignItems: "flex-end",
        gap,
        flexWrap: "nowrap",
      }}
    >
      {children}
    </View>
  );
}

function Value({ children }: { children: ReactNode }) {
  return (
    <Text
      face="display"
      weight={700}
      size={26}
      lineHeight={30}
      style={{ marginTop: 6 }}
      numberOfLines={1}
    >
      {children}
    </Text>
  );
}

function Big({ n, unit }: { n: number; unit: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "baseline",
        flexWrap: "wrap",
        columnGap: 5,
        marginTop: 6,
      }}
    >
      <Text face="display" weight={700} size={26} lineHeight={30}>
        {String(n)}
      </Text>
      <Text size={13} weight={600} tone="muted">
        {unit}
      </Text>
    </View>
  );
}

/** The seal of a limited account: a warning disc instead of the tick (the website's `sealOff`). */
function SealOff({ size }: { size: number }) {
  const t = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: t.colors.warnText,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.colors.warnBg,
      }}
    >
      <Icon name="alert" size={size * 0.5} tone="warnText" strokeWidth={2.6} />
    </View>
  );
}
