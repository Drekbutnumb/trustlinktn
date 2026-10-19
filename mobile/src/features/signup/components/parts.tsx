import { router, type Href } from "expo-router";
import { Fragment, type ReactNode } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { Button, ErrorLine, Icon, ProgressFill, Text, type IconName } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { useStepErrorText } from "../errors";
import { useSignupFlow } from "../useSignupFlow";
import { formatClock, secondsUntil, useNow } from "../web/hooks/useNow";

export const isolate = (chunks: ReactNode) => (
  <Fragment>
    {"⁦"}
    {chunks}
    {"⁩"}
  </Fragment>
);

export function StepError({
  code,
  retryAt = null,
}: {
  code: string | null;
  retryAt?: number | null;
}) {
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
      {t.rich("retryIn", {
        time: formatClock(seconds),
        clock: (chunks) => (
          <Text face="mono" size={13.5} weight={700} tone="redText">
            {chunks}
          </Text>
        ),
      })}
    </ErrorLine>
  );
}

type BoxTone = "ok" | "warn" | "neutral";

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

export function DoneStrip({
  name,
  value,
  badge,
  children,
}: {
  name: string;
  value: ReactNode;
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
      style={({ pressed }) => ({
        minHeight: 36,
        justifyContent: "center",
        paddingHorizontal: 4,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text
        size={size}
        weight={700}
        style={{
          textDecorationLine: "underline",
          textDecorationColor: t.colors.red,
          textDecorationStyle: "solid",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={{ height: 4, borderRadius: 2, backgroundColor: t.colors.line2, overflow: "hidden" }}
    >
      <ProgressFill value={value} color={t.colors.red} radius={2} duration={t.durations.slow} />
    </View>
  );
}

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
      <Button
        label={t("change")}
        variant="outline"
        size="lg"
        block
        onPress={actions.changeNumber}
      />
    </View>
  );
}

export function Spinner({ tone = "text" }: { tone?: keyof ThemeColors }) {
  const t = useTheme();
  return <ActivityIndicator size="small" color={t.colors[tone]} />;
}

export function useForwardIcon(): IconName {
  return "arrowRight";
}
