/**
 * Pieces the basket, the ordering steps and the orders share on the phone: the website's PriceTag
 * and ProductPhoto (components/brand), the route line (the list's compact one and the order page's
 * vertical timeline), the day on the parcel label, a check row, a pill, a top bar with its back
 * button, the sign-in gate. Kit candidates (reported): PriceTag, ProductPhoto, CheckRow, Pill, TopBar.
 */
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Pressable, View, type ViewStyle } from "react-native";
import Svg, { Polygon } from "react-native-svg";

import { Button, EmptyState, Icon, Screen, Skeleton, Text, type IconName } from "@/components/ui";
import { useMe } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { CATEGORY_ICONS, STEP_ICONS, STEP_STATUS } from "../data";
import { absoluteUrl, tintOf } from "../logic";
import { dayParts, progressOf, STEPS, type OrderLike } from "../orders/rules";

/* ---------------------------------------------------------------- PriceTag */

/** A price on its tag (a label with a hole), as the website's brand PriceTag. */
export function PriceTag({
  amount,
  unit,
  size = "md",
  align = "start",
}: {
  amount: string;
  unit: string;
  size?: "sm" | "md";
  /** Where it sits in a column. */
  align?: "start" | "end";
}) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const h = size === "sm" ? 24 : 32;
  return (
    <View
      accessible
      accessibilityLabel={`${amount} ${unit}`}
      style={{ flexDirection: "row", alignSelf: align === "end" ? "flex-end" : "flex-start", height: h }}
    >
      <Svg width={10} height={h} style={rtl ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Polygon points={`10,0 10,${h} 0,${h / 2}`} fill={t.colors.text} />
      </Svg>
      <View
        style={{
          height: h,
          justifyContent: "center",
          backgroundColor: t.colors.text,
          borderTopEndRadius: t.radii.xs,
          borderBottomEndRadius: t.radii.xs,
          paddingStart: size === "sm" ? 6 : 9,
          paddingEnd: size === "sm" ? 9 : 12,
        }}
      >
        <View
          style={{
            position: "absolute",
            start: -2,
            top: h / 2 - 2.5,
            width: 5,
            height: 5,
            borderRadius: 2.5,
            backgroundColor: t.colors.bg,
          }}
        />
        <Text face="mono" weight={700} size={size === "sm" ? 13 : 17} tone="bg" numberOfLines={1}>
          {amount}{" "}
          <Text face="mono" weight={700} size={10.5} tone="bg">
            {unit}
          </Text>
        </Text>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- ProductPhoto */

/** A product photo, or its placeholder in a store tint with the category's line icon. */
export function ProductPhoto({
  url,
  seed,
  size,
  category,
  radius,
  dim = false,
}: {
  url?: string | null;
  seed: string;
  size: number;
  category?: string | null;
  radius?: number;
  dim?: boolean;
}) {
  const t = useTheme();
  const uri = absoluteUrl(url, apiOrigin());
  const tint = `tint${tintOf(seed)}` as keyof ThemeColors;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: radius ?? t.radii.md,
        overflow: "hidden",
        backgroundColor: t.colors[tint],
        opacity: dim ? 0.6 : 1,
      }}
    >
      {uri ? (
        <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" transition={t.reducedMotion ? 0 : 150} />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", opacity: 0.85 }}>
          <Icon
            name={(category && CATEGORY_ICONS[category]) || "tag"}
            size={Math.round(size * 0.42)}
            tone="onPhoto"
            strokeWidth={1.4}
          />
        </View>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- Kicker */

/** A section's small mono kicker ("À VOUS", "BON DE COMMANDE"), in a colour token. */
export function Kicker({ children, tone = "faint" }: { children: ReactNode; tone?: keyof ThemeColors }) {
  return (
    <Text caps size={10.5} weight={600} tone={tone} accessibilityRole="header">
      {children}
    </Text>
  );
}

/* ---------------------------------------------------------------- the route line */

const NODE_TIME = { weekday: "short", day: "2-digit", month: "2-digit" } as const;

/** The five steps of the list's parcel label: solid = done, the current one in red, dots = left. */
export function RouteDots({ order, times }: { order: OrderLike; times?: Record<string, string | null | undefined> }) {
  const t = useTheme();
  const tr = useTranslations("orders.steps");
  const format = useFormatter();
  const p = progressOf(order);
  return (
    <View accessible accessibilityLabel={tr("aria")} style={{ flexDirection: "row" }} testID="route-line">
      {STEPS.map((s, i) => {
        const done = i < p.done;
        const current = i === p.current;
        const at = times?.[STEP_STATUS[i]];
        return (
          <View key={s} style={{ flex: 1, alignItems: "center", gap: 3 }}>
            {i > 0 ? (
              <View
                style={{
                  position: "absolute",
                  top: 10,
                  start: "-50%",
                  end: "50%",
                  height: 2,
                  backgroundColor: i <= p.done - 1 ? t.colors.text : t.colors.line,
                }}
              />
            ) : null}
            <View
              style={{
                zIndex: 1,
                width: 22,
                height: 22,
                borderRadius: 11,
                borderWidth: 2,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: done && !current ? t.colors.text : t.colors.bg,
                borderColor: done && !current ? t.colors.text : current ? t.colors.red : t.colors.lineHi,
              }}
            >
              {done && !current ? <Icon name="check" size={11} strokeWidth={3} tone="bg" /> : null}
            </View>
            <Text size={10.5} weight={700} tone={done || current ? "text" : "muted"} align="center" lineHeight={13}>
              {tr(s)}
            </Text>
            {at ? (
              <Text face="mono" size={9.5} tone="muted" align="center">
                {format.dateTime(new Date(at), NODE_TIME)}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** The one-order page's route as a timeline (drawing orders-desktop, laid out down the phone): each
 * step with its icon and its time; the current one in red, pulsing unless motion is reduced. */
export function Timeline({
  order,
  times,
  due,
}: {
  order: OrderLike;
  times: Record<string, string | null | undefined>;
  due?: string | null;
}) {
  const tr = useTranslations("orders.steps");
  const format = useFormatter();
  const p = progressOf(order);
  const dueDay = dayParts(due);
  const stamp = (iso: string) => {
    const d = new Date(iso);
    return `${format.dateTime(d, NODE_TIME)} · ${format.dateTime(d, { hour: "2-digit", minute: "2-digit" })}`;
  };
  return (
    <View accessibilityLabel={tr("aria")} testID="route-line">
      {STEPS.map((s, i) => {
        const done = i < p.done && i !== p.current;
        const current = i === p.current;
        const at = times[STEP_STATUS[i]];
        const when = done
          ? at
            ? stamp(at)
            : ""
          : current
            ? tr("now")
            : i === 4 && dueDay
              ? tr("due", { day: format.dateTime(dueDay.date, { weekday: "short", day: "2-digit" }) })
              : "";
        const last = i === STEPS.length - 1;
        return (
          <View
            key={s}
            style={{ flexDirection: "row", gap: 12 }}
            accessible
            accessibilityLabel={`${tr(s)}${when ? `, ${when}` : ""}`}
            accessibilityState={{ selected: current }}
          >
            <View style={{ alignItems: "center", width: 32 }}>
              <Node done={done} current={current} icon={STEP_ICONS[i]} />
              {!last ? <Connector solid={i < p.done - 1} /> : null}
            </View>
            <View style={{ flex: 1, paddingTop: 5, paddingBottom: last ? 0 : 14, gap: 1 }}>
              <Text size={14} weight={current ? 700 : 600} tone={done || current ? "text" : "faint"}>
                {tr(s)}
              </Text>
              {when ? (
                <Text face="mono" size={11} tone={current ? "redText" : "faint"}>
                  {when}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Node({ done, current, icon }: { done: boolean; current: boolean; icon: IconName }) {
  const t = useTheme();
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!current || t.reducedMotion) return;
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: t.durations.sweep, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [current, pulse, t.reducedMotion, t.durations.sweep]);
  return (
    <View style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}>
      {current && !t.reducedMotion ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            width: 32,
            height: 32,
            borderRadius: 16,
            borderWidth: 2,
            borderColor: t.colors.red,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }],
          }}
        />
      ) : null}
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: done ? t.colors.text : t.colors.bg,
          borderWidth: done ? 0 : current ? 2 : 1,
          borderColor: current ? t.colors.red : t.colors.lineHi,
        }}
      >
        <Icon
          name={done ? "check" : icon}
          size={15}
          strokeWidth={done ? 3 : 2.1}
          tone={done ? "bg" : current ? "redText" : "faint"}
        />
      </View>
    </View>
  );
}

/** What links two steps: a solid line once done, dashes for what is left. */
function Connector({ solid }: { solid: boolean }) {
  const t = useTheme();
  if (solid) return <View style={{ width: 2, flex: 1, minHeight: 18, backgroundColor: t.colors.text }} />;
  return (
    <View style={{ flex: 1, minHeight: 18, alignItems: "center", justifyContent: "space-evenly", paddingVertical: 2 }}>
      {[0, 1, 2].map((k) => (
        <View key={k} style={{ width: 2, height: 4, borderRadius: 1, backgroundColor: t.colors.lineHi }} />
      ))}
    </View>
  );
}

/* ---------------------------------------------------------------- the day on the label */

/** The big day on the parcel label ("LIVRÉ ? 01 JEU. oct."). */
export function DayStub({
  iso,
  label,
  tone = "warn",
  big = false,
}: {
  iso: string | null | undefined;
  label: string;
  tone?: "warn" | "red" | "faint";
  big?: boolean;
}) {
  const format = useFormatter();
  const d = dayParts(iso);
  const toneKey: keyof ThemeColors = tone === "red" ? "redText" : tone === "faint" ? "faint" : "warnText";
  return (
    <View style={{ gap: 4 }}>
      <Text caps size={10.5} weight={600} tone={toneKey}>
        {label}
      </Text>
      {d ? (
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
          <Text face="display" weight={700} size={big ? 44 : 34} lineHeight={big ? 44 : 34}>
            {d.day}
          </Text>
          <View style={{ paddingBottom: 3 }}>
            <Text face="display" weight={700} size={13.5} style={{ textTransform: "uppercase" }}>
              {format.dateTime(d.date, { weekday: "short" })}
            </Text>
            <Text size={12} tone="muted">
              {format.dateTime(d.date, { month: "short" })}
            </Text>
          </View>
        </View>
      ) : (
        <Text face="display" weight={700} size={22} tone="muted">
          —
        </Text>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- small controls */

/** A check box row (consent, commitment): the whole row is the tap target. */
export function CheckRow({
  checked,
  onChange,
  label,
  testID,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 52,
        padding: 12,
        borderRadius: t.radii.md,
        borderWidth: 1,
        borderColor: checked ? t.colors.lineHi : t.colors.line,
        backgroundColor: pressed ? t.colors.panel2 : "transparent",
      })}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: t.radii.xs,
          borderWidth: 2,
          borderColor: checked ? t.colors.text : t.colors.lineHi,
          backgroundColor: checked ? t.colors.text : "transparent",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {checked ? <Icon name="check" size={13} strokeWidth={3} tone="bg" /> : null}
      </View>
      <Text weight={700} size={14} style={{ flex: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A round pill that toggles (a ready note, a day, "Oui / Non"). */
export function Pill({
  label,
  on,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        minHeight: 38,
        paddingHorizontal: 14,
        borderRadius: 19,
        borderWidth: 1,
        justifyContent: "center",
        borderColor: on ? t.colors.text : t.colors.line,
        backgroundColor: on ? t.colors.text : pressed ? t.colors.panel2 : "transparent",
        opacity: disabled ? 0.45 : 1,
      })}
    >
      <Text size={13} weight={700} tone={on ? "bg" : "text"} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A row that opens a picker sheet (the phone's form of a `<select>`). */
export function SelectField({
  label,
  value,
  placeholder,
  onPress,
  testID,
}: {
  label: string;
  value: string | null;
  placeholder: string;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text size={13} weight={600} tone="muted">
        {label}
      </Text>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? placeholder}`}
        onPress={onPress}
        style={({ pressed }) => ({
          minHeight: 46,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 12,
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: pressed ? t.colors.lineHi : t.colors.line,
          backgroundColor: t.colors.input,
        })}
      >
        <Text style={{ flex: 1 }} tone={value ? "text" : "faint"} numberOfLines={1}>
          {value ?? placeholder}
        </Text>
        <Icon name="chevronDown" size={16} tone="muted" />
      </Pressable>
    </View>
  );
}

/** One choice of a picker sheet (a governorate, a reason): a radio row. */
export function RadioRow({
  label,
  selected,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 48,
        paddingHorizontal: 12,
        borderRadius: t.radii.md,
        backgroundColor: selected ? t.colors.panel2 : pressed ? t.colors.panel : "transparent",
        opacity: disabled ? 0.45 : 1,
      })}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: 2,
          borderColor: selected ? t.colors.red : t.colors.lineHi,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selected ? <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: t.colors.red }} /> : null}
      </View>
      <Text weight={selected ? 700 : 500} style={{ flex: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A screen's top bar: the back button (44 px), the title, something at the end. */
export function TopBar({
  title,
  onBack,
  backLabel,
  end,
  sub,
}: {
  title: string;
  onBack: () => void;
  backLabel: string;
  end?: ReactNode;
  sub?: ReactNode;
}) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          onPress={onBack}
          hitSlop={6}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: t.radii.tile,
            borderWidth: 1,
            borderColor: t.colors.line,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed ? t.colors.panel2 : "transparent",
          })}
        >
          <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={18} strokeWidth={2.4} />
        </Pressable>
        <Text face="display" weight={700} size={24} style={{ flex: 1 }} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {end}
      </View>
      {sub}
    </View>
  );
}

/** Go back where the reader came from, or to a page of the app when the screen was opened directly. */
export function goBack(fallback: string) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as Href);
}

/** A dot of a colour token (a status, a tier). */
export function Dot({ color, size = 8, style }: { color: string; size?: number; style?: ViewStyle }) {
  return <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]} />;
}

/* ---------------------------------------------------------------- the sign-in gate */

/** Signed-in screens (the website's RequireAuth): a guest gets the way to sign in instead. */
export function SignedIn({ children }: { children: ReactNode }) {
  const { me, isSignedIn, loading } = useMe();
  const tErr = useTranslations("errors.codes");
  const tHead = useTranslations("header");
  if (!isSignedIn && !me && loading)
    return (
      <Screen>
        <Skeleton height={28} width="60%" />
        <Skeleton height={140} />
        <Skeleton height={90} />
      </Screen>
    );
  if (!isSignedIn)
    return (
      <Screen>
        <EmptyState
          icon="lock"
          title={tErr("unauthorized")}
          action={<Button style={{ alignSelf: "center" }} label={tHead("signIn")} onPress={() => router.push("/sign-in" as Href)} />}
        />
      </Screen>
    );
  return <>{children}</>;
}
