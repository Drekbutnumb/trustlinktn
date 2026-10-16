/**
 * Small parts of the sign-up screens, from the website's step stack: the error line (red cross
 * badge), the rate-limit countdown, the status boxes of the endings, the flag of the +216 box,
 * the folded strips of a done step and of a step ahead, the progress bar, the number dot, the
 * "this number already has an account" notice.
 */
import { router, type Href } from "expo-router";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { Button, Icon, Text, type IconName } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { useStepErrorText } from "../errors";
import { useSignupFlow } from "../useSignupFlow";
import { formatClock, secondsUntil, useNow } from "../web/hooks/useNow";

/** Keeps a `@handle`, a number or a code in reading order inside an Arabic sentence. */
export const isolate = (chunks: ReactNode) => (
  <Fragment>
    {"⁦"}
    {chunks}
    {"⁩"}
  </Fragment>
);

/* ---------------------------------------------------------------- error line */

/** The round red badge with a cross (website `badgeError`). */
export function ErrorBadge() {
  const t = useTheme();
  return (
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.colors.accBg,
      }}
    >
      <Icon name="close" size={10} strokeWidth={3.6} tone="redText" />
    </View>
  );
}

/** A red line with its badge, announced when it appears. */
export function ErrorLine({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
    >
      <ErrorBadge />
      <Text size={13.5} weight={700} tone="redText" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/**
 * An error of a step (`signup.errors.<code>`). A `rate_limited` answer that said when to retry
 * counts down ("Réessayez dans 0:42") and goes away when the wait is over.
 */
export function StepError({ code, retryAt = null }: { code: string | null; retryAt?: number | null }) {
  const text = useStepErrorText();
  if (!code) return null;
  if (code === "rate_limited" && retryAt) return <RetryCountdown retryAt={retryAt} />;
  return <ErrorLine testID="step-error">{text(code)}</ErrorLine>;
}

function RetryCountdown({ retryAt }: { retryAt: number }) {
  const t = useTranslations("signup.stack");
  const seconds = secondsUntil(retryAt, useNow());
  if (seconds === 0) return null;
  return (
    <ErrorLine testID="step-error">
      {t.rich("retryIn", { time: formatClock(seconds), clock: (chunks) => <Text face="mono" size={13.5} weight={700} tone="redText">{chunks}</Text> })}
    </ErrorLine>
  );
}

/* ---------------------------------------------------------------- status boxes */

type BoxTone = "ok" | "warn" | "neutral";

/** The status boxes of the endings: green "found", amber "not yet", grey "a moderator checks". */
export function StatusBox({
  tone,
  icon,
  children,
  testID,
}: {
  tone: BoxTone;
  icon: IconName;
  children: ReactNode;
  testID?: string;
}) {
  const t = useTheme();
  const look: Record<BoxTone, { bg: string; border: string; fg: keyof ThemeColors }> = {
    ok: { bg: t.colors.greenBg, border: t.colors.okLine, fg: "green" },
    warn: { bg: t.colors.warnBg, border: t.colors.warnBg, fg: "warnText" },
    neutral: { bg: t.colors.panel2, border: t.colors.panel2, fg: "text" },
  };
  const l = look[tone];
  return (
    <View
      testID={testID}
      accessibilityRole={tone === "warn" ? "alert" : undefined}
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: t.radii.md,
        borderWidth: 1,
        borderColor: l.border,
        backgroundColor: l.bg,
      }}
    >
      <View style={{ paddingTop: 2 }}>
        <Icon name={icon} size={16} strokeWidth={tone === "ok" ? 3 : 2.2} tone={l.fg} />
      </View>
      <Text size={14.5} weight={700} tone={l.fg} style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- flag */

/** The Tunisian flag of the +216 box (red field, white disc, red crescent and star). */
export function TunisiaFlag({ width = 24 }: { width?: number }) {
  const t = useTheme();
  const height = (width * 2) / 3;
  return (
    <Svg width={width} height={height} viewBox="0 0 30 20">
      <Rect x={0} y={0} width={30} height={20} rx={2} fill={t.colors.red} />
      <Circle cx={15} cy={10} r={5} fill={t.colors.onRed} />
      <Circle cx={15.6} cy={10} r={3.75} fill={t.colors.red} />
      <Circle cx={16.6} cy={10} r={3} fill={t.colors.onRed} />
      <Path
        fill={t.colors.red}
        d="M14.6 10 L16.75 10.7 L16.75 12.95 L18.07 11.12 L20.2 11.82 L18.88 10 L20.2 8.18 L18.07 8.88 L16.75 7.05 L16.75 9.3 Z"
      />
    </Svg>
  );
}

/* ---------------------------------------------------------------- dots and strips */

/** The green check dot (done strips, the ending card). */
export function CheckDot({ size = 28 }: { size?: number }) {
  const t = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.colors.green,
        borderWidth: 4,
        borderColor: t.colors.greenBg,
      }}
    >
      <Icon name="check" size={size * 0.45} strokeWidth={3.4} tone="bg" />
    </View>
  );
}

/** The red number dot of the open step. */
export function NumberDot({ n }: { n: number }) {
  const t = useTheme();
  return (
    <View
      style={{
        width: 30,
        height: 30,
        borderRadius: 15,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.colors.red,
        borderWidth: 4,
        borderColor: t.colors.accBg,
      }}
    >
      <Text face="mono" weight={700} size={13} tone="onRed" lineHeight={16}>
        {String(n)}
      </Text>
    </View>
  );
}

/** A finished step folded into a green strip (its name, what was given, its own buttons). */
export function DoneStrip({
  name,
  value,
  badge,
  children,
}: {
  name: string;
  value: ReactNode;
  /** Next to the name (the phone's "chiffré" pill). */
  badge?: ReactNode;
  children?: ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      testID="done-strip"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 50,
        paddingStart: 12,
        paddingEnd: 6,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: t.colors.line,
        backgroundColor: t.colors.strip,
      }}
    >
      <CheckDot size={24} />
      <View style={{ flex: 1, minWidth: 0, paddingVertical: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text weight={700} size={13.5} numberOfLines={1}>
            {name}
          </Text>
          {badge}
        </View>
        <Text face="mono" size={13} tone="muted" numberOfLines={1}>
          {value}
        </Text>
      </View>
      {children}
    </View>
  );
}

/** A step still ahead: dashed strip, dashed number, what it will ask, a padlock. */
export function NextStrip({ number, name, hint }: { number: number; name: string; hint: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 50,
        paddingHorizontal: 12,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.colors.line,
      }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          borderWidth: 1.5,
          borderStyle: "dashed",
          borderColor: t.colors.lineHi,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text face="mono" weight={600} size={11.5} tone="faint" lineHeight={14}>
          {String(number)}
        </Text>
      </View>
      <Text weight={700} size={14} tone="faint">
        {name}
      </Text>
      <Text size={12.5} tone="faint" numberOfLines={1} style={{ flex: 1 }}>
        {hint}
      </Text>
      <Icon name="lock" size={15} strokeWidth={2.2} tone="faint" />
    </View>
  );
}

/** A small "chiffré" pill (the phone strip). */
export function Pill({ icon, label }: { icon: IconName; label: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 22,
        paddingHorizontal: 8,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: t.colors.line,
        backgroundColor: t.colors.panel2,
      }}
    >
      <Icon name={icon} size={11} strokeWidth={2.6} tone="muted" />
      <Text size={11.5} weight={700} tone="muted" lineHeight={14}>
        {label}
      </Text>
    </View>
  );
}

/** An underlined text button (the website's red-underlined links: "Modifier", "Prendre @x"). */
export function TextLink({
  label,
  onPress,
  accessibilityLabel,
  testID,
  size = 14,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
  size?: number;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({ minHeight: 36, justifyContent: "center", paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 })}
    >
      <Text
        size={size}
        weight={700}
        style={{ textDecorationLine: "underline", textDecorationColor: t.colors.red, textDecorationStyle: "solid" }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- progress */

/** The phone's progress bar: one screen per part, filled to `value` (0..1). */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const t = useTheme();
  const width = useState(() => new Animated.Value(value))[0];
  useEffect(() => {
    if (t.reducedMotion) {
      width.setValue(value);
      return;
    }
    Animated.timing(width, {
      toValue: value,
      duration: t.durations.slow,
      easing: Easing.bezier(...(t.easings.out as unknown as [number, number, number, number])),
      useNativeDriver: false,
    }).start();
  }, [value, width, t.reducedMotion, t.durations.slow, t.easings.out]);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={{ height: 4, borderRadius: 2, backgroundColor: t.colors.line2, overflow: "hidden" }}
    >
      <Animated.View
        style={{
          height: 4,
          borderRadius: 2,
          backgroundColor: t.colors.red,
          width: width.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
        }}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- account exists */

/**
 * The code was right but the number already has an account (`account_exists`, said only once
 * the code is proven): sign in, or use another number. The number never goes into the link.
 */
export function AccountExists() {
  const t = useTranslations("signup.code.exists");
  const forward = useForwardIcon();
  const th = useTheme();
  const { actions } = useSignupFlow();
  return (
    <View
      testID="account-exists"
      accessibilityLiveRegion="polite"
      style={{
        gap: 12,
        padding: 14,
        borderRadius: th.radii.tile,
        borderWidth: 1,
        borderColor: th.colors.lineHi,
        backgroundColor: th.colors.panel2,
      }}
    >
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="user" size={17} strokeWidth={2.2} />
          <Text weight={700} size={15} style={{ flex: 1 }}>
            {t("title")}
          </Text>
        </View>
        <Text size={14} tone="muted">
          {t("text")}
        </Text>
      </View>
      <Button
        label={t("signIn")}
        iconEnd={forward}
        size="lg"
        block
        onPress={() => router.replace("/sign-in" as Href)}
      />
      <Button label={t("change")} variant="outline" size="lg" block onPress={actions.changeNumber} />
    </View>
  );
}

/** A small spinner in a theme colour. */
export function Spinner({ tone = "text" }: { tone?: keyof ThemeColors }) {
  const t = useTheme();
  return <ActivityIndicator size="small" color={t.colors[tone]} />;
}

/** The arrow that points forward in the reading direction (left in Arabic). */
export function useForwardIcon(): IconName {
  const { rtl } = useAppLocale();
  return rtl ? "arrowLeft" : "arrowRight";
}
