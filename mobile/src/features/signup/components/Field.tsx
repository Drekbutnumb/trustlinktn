/**
 * One field of the profile pages (website profile/Field.tsx): the label row with its privacy pill
 * ("privé" filled grey + padlock, "public" outlined + eye), the 50 px input with its leading icon
 * (or the mono "@" of the nickname), an optional trailing part (eye toggle, match check) and the
 * line under it (hint, live status or error). The border follows the field's state.
 */
import { useState, type ReactNode, type Ref } from "react";
import { TextInput, View, type TextInputProps } from "react-native";

import { Icon, Text, type IconName } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type Theme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

export type Privacy = "private" | "public";

/**
 * Border of a field: `ok` green, `warn` amber (a format the server would refuse), `error` red
 * (taken, refused by the server), `bad` the softer red of a password that does not pass yet.
 */
export type FieldTone = "neutral" | "ok" | "warn" | "error" | "bad";

function borderOf(t: Theme, tone: FieldTone, focused: boolean): string {
  switch (tone) {
    case "ok":
      return t.colors.green;
    case "warn":
      return t.colors.amber;
    case "error":
      return t.colors.red;
    case "bad":
      return t.colors.accLine;
    default:
      return focused ? t.colors.lineHi : t.colors.line;
  }
}

export function PrivacyPill({ privacy }: { privacy: Privacy }) {
  const t = useTranslations("signup.profile.privacy");
  const th = useTheme();
  const isPrivate = privacy === "private";
  return (
    <View
      testID={`privacy-${privacy}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 24,
        paddingHorizontal: 9,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: isPrivate ? th.colors.line : th.colors.lineHi,
        backgroundColor: isPrivate ? th.colors.panel2 : "transparent",
      }}
    >
      <Icon
        name={isPrivate ? "lock" : "eye"}
        size={isPrivate ? 12 : 13}
        strokeWidth={2.4}
        tone={isPrivate ? "muted" : "text"}
      />
      <Text size={11.5} weight={700} tone={isPrivate ? "muted" : "text"} lineHeight={14}>
        {t(privacy)}
      </Text>
    </View>
  );
}

export interface FieldProps extends Omit<TextInputProps, "style"> {
  label: string;
  privacy?: Privacy;
  /** Leading icon, or `"at"` for the nickname's mono "@", or nothing. */
  lead?: IconName | "at";
  tone?: FieldTone;
  /** JetBrains Mono (nickname, passwords, store link). */
  mono?: boolean;
  /** Drawn over the input's end (eye toggle, match check): leaves room for it. */
  trailing?: ReactNode;
  /** The line(s) under the input (hint, status, error). */
  note?: ReactNode;
  /** Reading direction of the value: links, nicknames and passwords stay left to right. */
  ltr?: boolean;
  inputRef?: Ref<TextInput>;
  testID?: string;
}

export function Field({
  label,
  privacy,
  lead,
  tone = "neutral",
  mono = false,
  trailing,
  note,
  ltr = false,
  inputRef,
  testID,
  onFocus,
  onBlur,
  ...input
}: FieldProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const [focused, setFocused] = useState(false);
  const leftToRight = ltr || mono;
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Text size={14} weight={700} style={{ flexShrink: 1 }}>
          {label}
        </Text>
        {privacy ? <PrivacyPill privacy={privacy} /> : null}
      </View>
      {/* A link, a nickname or a password reads left to right in every language: "@" first. */}
      <View
        style={{
          position: "relative",
          justifyContent: "center",
          direction: leftToRight ? "ltr" : undefined,
        }}
      >
        <TextInput
          ref={inputRef}
          testID={testID}
          accessibilityLabel={label}
          placeholderTextColor={t.colors.faint}
          selectionColor={t.colors.red}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={{
            height: 50,
            borderRadius: t.radii.md,
            borderWidth: tone === "neutral" && !focused ? 1 : 1.5,
            borderColor: borderOf(t, tone, focused),
            backgroundColor: t.colors.input,
            color: t.colors.text,
            fontFamily: fontFamily(mono ? "mono" : "sans", 400, rtl && !leftToRight),
            fontSize: 16,
            paddingStart: lead === "at" ? 34 : lead ? 42 : 14,
            paddingEnd: trailing ? 50 : 14,
            textAlign: leftToRight ? "left" : rtl ? "right" : "left",
            writingDirection: leftToRight ? "ltr" : rtl ? "rtl" : "ltr",
            // the browser preview draws its own focus ring over the field's border
            outlineWidth: 0,
          }}
          {...input}
        />
        {lead ? (
          <View
            pointerEvents="none"
            style={{ position: "absolute", start: 14, top: 0, bottom: 0, justifyContent: "center" }}
          >
            {lead === "at" ? (
              <Text face="mono" size={16} tone="faint">
                @
              </Text>
            ) : (
              <Icon name={lead} size={17} strokeWidth={2} tone="faint" />
            )}
          </View>
        ) : null}
        {trailing ? (
          <View
            style={{ position: "absolute", end: 3, top: 0, bottom: 0, justifyContent: "center" }}
          >
            {trailing}
          </View>
        ) : null}
      </View>
      {note}
    </View>
  );
}

/** The grey hint under a field. */
export function FieldHint({ children }: { children: ReactNode }) {
  return (
    <Text size={12.5} tone="muted">
      {children}
    </Text>
  );
}

/** A server (or format) error under a field: announced when it appears. */
export function FieldError({ children }: { children: ReactNode }) {
  return (
    <Text
      size={12.5}
      weight={600}
      tone="redText"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID="field-error"
    >
      {children}
    </Text>
  );
}
