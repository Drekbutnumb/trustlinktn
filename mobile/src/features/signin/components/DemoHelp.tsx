/**
 * The website's dev-only demo box (frontend/src/features/demo DemoBox), as a dashed card at the
 * end of the screen: the last SMS the app sent to the number being typed (read from the real dev
 * inbox) with "Remplir le code", "Recommencer depuis le début", and "Se connecter en tant que"
 * one of the demo accounts (folded by default). It exists only when the API serves the demo
 * tools; nothing here is simulated. So the jury demo works without a real SMS.
 */
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { devLoginAs, toApiError, type DevPersona } from "../api";
import { loginErrorKey, personaName, splitAtCode } from "../data";
import { useLastSms } from "../hooks";
import { formatFullPhone } from "../web/components/sms/phone";

export interface DemoHelpProps {
  personas: readonly DevPersona[];
  /** E.164 number whose last SMS code is shown (null before a full number is typed). */
  phone: string | null;
  /** Fills the screen's code boxes (code step only). */
  onFillCode?: (code: string) => void;
  onReset: () => void;
  /** Signed in as a demo account: leave the screen like after a sign-in. */
  onSignedIn: () => void;
}

export function DemoHelp({ personas, phone, onFillCode, onReset, onSignedIn }: DemoHelpProps) {
  const t = useTranslations("demo");
  const theme = useTheme();
  const [open, setOpen] = useState(true);
  const [showPersonas, setShowPersonas] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string; code: string } | null>(null);
  const sms = useLastSms(phone, open, onFillCode !== undefined);
  const accounts = personas.filter((p) => p.can_sign_in);
  const [before, after] = sms ? splitAtCode(sms) : ["", ""];
  const national = phone ? phone.replace(/^\+216/, "") : "";

  async function signInAs(key: string) {
    setPending(key);
    setError(null);
    try {
      await devLoginAs(key);
      onSignedIn();
    } catch (failure) {
      const { code } = toApiError(failure);
      setError({ key: loginErrorKey(code), code });
    } finally {
      setPending(null);
    }
  }

  return (
    <View
      testID="demo-help"
      style={{
        borderRadius: theme.radii.strip,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.console,
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? t("fold") : t("unfold")}
        aria-expanded={open}
        onPress={() => setOpen((v) => !v)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 44,
          paddingStart: 12,
          paddingEnd: 8,
        }}
      >
        <View
          style={{
            height: 22,
            paddingHorizontal: 8,
            borderRadius: theme.radii.xs,
            backgroundColor: theme.colors.warnBg,
            justifyContent: "center",
          }}
        >
          <Text face="mono" weight={700} size={11} tone="warnText">
            {t("chip")}
          </Text>
        </View>
        <Text size={11.5} tone="faint" style={{ flex: 1 }} numberOfLines={1}>
          {t("localOnly")}
        </Text>
        <Icon name={open ? "minus" : "plus"} size={14} strokeWidth={2.6} tone="muted" />
      </Pressable>

      {open ? (
        <View style={{ gap: 10, paddingHorizontal: 14, paddingBottom: 14 }}>
          {sms && phone ? (
            <View testID="demo-sms" style={{ gap: 8 }}>
              <Text size={12} tone="muted">
                {t.rich("lastSms", {
                  number: formatFullPhone(national),
                  phone: (chunks) => (
                    <Text face="mono" size={12} tone="muted">
                      {chunks}
                    </Text>
                  ),
                })}
              </Text>
              <View
                style={{
                  borderRadius: theme.radii.sm,
                  borderWidth: 1,
                  borderColor: theme.colors.line2,
                  backgroundColor: theme.colors.input,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                }}
              >
                <Text face="mono" size={13}>
                  {before}
                  <Text face="mono" size={13} weight={700}>
                    {sms.code}
                  </Text>
                  {after}
                </Text>
              </View>
              {onFillCode ? (
                <Button
                  testID="demo-fill"
                  label={t("fillCode")}
                  variant="outline"
                  size="lg"
                  block
                  onPress={() => onFillCode(sms.code)}
                />
              ) : null}
            </View>
          ) : null}

          <Button
            label={t("reset")}
            variant="secondary"
            size="lg"
            block
            icon="reset"
            onPress={onReset}
          />

          {accounts.length > 0 ? (
            <>
              <Pressable
                accessibilityRole="button"
                aria-expanded={showPersonas}
                onPress={() => setShowPersonas((v) => !v)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  minHeight: 44,
                }}
              >
                <Text size={12.5} tone="muted">
                  {t("signInAs")} ({accounts.length})
                </Text>
                <View style={showPersonas ? { transform: [{ rotate: "180deg" }] } : undefined}>
                  <Icon name="chevronDown" size={14} strokeWidth={2.4} tone="muted" />
                </View>
              </Pressable>
              {showPersonas ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {accounts.map((persona) => (
                    <Pressable
                      key={persona.key}
                      testID={`demo-persona-${persona.key}`}
                      accessibilityRole="button"
                      accessibilityLabel={persona.label}
                      disabled={pending !== null}
                      onPress={() => void signInAs(persona.key)}
                      style={({ pressed }) => ({
                        minHeight: 40,
                        justifyContent: "center",
                        paddingHorizontal: 12,
                        borderRadius: theme.radii.pill,
                        borderWidth: 1,
                        borderColor: theme.colors.lineHi,
                        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                        opacity: pending !== null && pending !== persona.key ? 0.5 : 1,
                      })}
                    >
                      <Text size={12.5} weight={700}>
                        {personaName(persona.label)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {error ? (
                <Text size={12.5} weight={700} tone="redText" accessibilityRole="alert">
                  {t(`errors.${error.key as "unknown"}`, { code: error.code })}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
