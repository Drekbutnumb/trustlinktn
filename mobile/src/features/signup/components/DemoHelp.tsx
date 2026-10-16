/**
 * The demo help of the sign-up (the website's dev-only demo box, features/demo/DemoBox.tsx), as a
 * dashed card under the step: the last SMS the app sent to the typed number (read from the real
 * dev inbox, `GET /dev/inbox`) with "Remplir le code", "Recommencer depuis le début", and "Se
 * connecter en tant que" a demo persona. It exists only when the API serves the demo tools
 * (`GET /dev/personas` answers); nothing here is simulated.
 */
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { devInbox, devLoginAs, devPersonas, toApiError, type DevPersona } from "@/lib/api";
import { DEMO_TOOLS } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  INBOX_LIMIT,
  INBOX_POLL_MS,
  latestSms,
  personaName,
  safeNextPath,
  splitAtCode,
  type LastSms,
} from "../data";
import { formatFullPhone, isValidPhone, toE164 } from "../rules";
import { useSignupFlow } from "../useSignupFlow";
import { isolate, Spinner } from "./parts";

/** The login-as errors the demo words name (`demo.errors.<code>`); others: `unknown`. */
const LOGIN_ERROR_CODES = [
  "persona_not_found",
  "no_account",
  "account_inactive",
  "rate_limited",
  "network_error",
];

/** The demo personas, or null when the demo tools are off (also: not probed yet). */
function useDemoPersonas(): DevPersona[] | null {
  const [personas, setPersonas] = useState<DevPersona[] | null>(null);
  useEffect(() => {
    if (!DEMO_TOOLS) return;
    let live = true;
    devPersonas()
      .then((list) => {
        if (live) setPersonas(list);
      })
      .catch(() => {
        if (live) setPersonas(null);
      });
    return () => {
      live = false;
    };
  }, []);
  return personas;
}

/** The last SMS code sent to `e164`, read every 2 s while `active`. */
function useLastSms(e164: string | null, active: boolean): LastSms | null {
  const [found, setFound] = useState<{ phone: string; sms: LastSms } | null>(null);
  useEffect(() => {
    if (!active || !e164) return;
    let stopped = false;
    let busy = false;
    let controller: AbortController | null = null;
    const read = async () => {
      if (busy) return;
      busy = true;
      controller = new AbortController();
      try {
        const messages = await devInbox({ limit: INBOX_LIMIT, signal: controller.signal });
        if (stopped) return;
        const sms = latestSms(messages, e164);
        setFound((previous) => {
          if (!sms) return previous?.phone === e164 ? null : previous;
          if (
            previous?.phone === e164 &&
            previous.sms.at === sms.at &&
            previous.sms.text === sms.text
          )
            return previous;
          return { phone: e164, sms };
        });
      } catch {
        // Offline or the backend restarting: keep the last code, the next tick tries again.
      } finally {
        busy = false;
      }
    };
    void read();
    const id = setInterval(() => void read(), INBOX_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(id);
      controller?.abort();
    };
  }, [active, e164]);
  return found && found.phone === e164 ? found.sms : null;
}

export function DemoHelp() {
  const personas = useDemoPersonas();
  if (!personas) return null;
  return <DemoCard personas={personas} />;
}

function DemoCard({ personas }: { personas: DevPersona[] }) {
  const t = useTranslations("demo");
  const th = useTheme();
  const { state, actions } = useSignupFlow();
  const params = useLocalSearchParams<{ next?: string }>();
  const [open, setOpen] = useState(true);
  const [showPersonas, setShowPersonas] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const e164 = isValidPhone(state.phone) ? toE164(state.phone) : null;
  const onCode = state.step === "code";
  const sms = useLastSms(e164, open && (state.step === "phone" || onCode));
  const accounts = personas.filter((p) => p.can_sign_in);
  const [before, after] = sms ? splitAtCode(sms) : ["", ""];

  async function signInAs(key: string) {
    setPending(key);
    setError(null);
    try {
      await devLoginAs(key);
      const next = Array.isArray(params.next) ? params.next[0] : params.next;
      const href = safeNextPath(next);
      router.replace((href === "/" ? "/home" : href) as Href);
    } catch (failure) {
      setError(toApiError(failure).code);
    } finally {
      setPending(null);
    }
  }

  const chip = (
    <View
      style={{
        height: 22,
        paddingHorizontal: 8,
        justifyContent: "center",
        borderRadius: th.radii.xs,
        backgroundColor: th.colors.warnBg,
      }}
    >
      <Text
        face="mono"
        size={11}
        weight={700}
        tone="warnText"
        lineHeight={14}
        style={{ letterSpacing: 1.1 }}
      >
        {t("chip")}
      </Text>
    </View>
  );

  return (
    <View
      testID="signup-demo"
      accessibilityLabel={t("label")}
      style={{
        borderRadius: th.radii.strip,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: th.colors.lineHi,
        backgroundColor: th.colors.console,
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
          paddingHorizontal: 12,
        }}
      >
        {chip}
        <Text size={11.5} tone="faint" style={{ flex: 1 }} numberOfLines={1}>
          {t("localOnly")}
        </Text>
        <Icon name={open ? "minus" : "plus"} size={14} strokeWidth={2.6} tone="muted" />
      </Pressable>

      {open ? (
        <View style={{ gap: 10, paddingHorizontal: 12, paddingBottom: 12 }}>
          {sms && e164 ? (
            <View style={{ gap: 8 }} testID="demo-sms">
              <Text size={12} tone="muted">
                {t.rich("lastSms", {
                  number: formatFullPhone(state.phone),
                  phone: (chunks) => (
                    <Text face="mono" size={12} tone="muted">
                      {isolate(chunks)}
                    </Text>
                  ),
                })}
              </Text>
              <View
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: th.radii.sm,
                  borderWidth: 1,
                  borderColor: th.colors.line2,
                  backgroundColor: th.colors.input,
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
              {onCode ? (
                <DemoButton
                  testID="demo-fill-code"
                  label={t("fillCode")}
                  onPress={() => actions.setCode(sms.code)}
                />
              ) : null}
            </View>
          ) : null}

          <DemoButton
            testID="demo-reset"
            label={t("reset")}
            icon="reset"
            onPress={actions.reset}
            filled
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
                  minHeight: 36,
                }}
              >
                <Text size={12} tone="muted">
                  {t("signInAs")} ({accounts.length})
                </Text>
                <Icon
                  name={showPersonas ? "minus" : "chevronDown"}
                  size={14}
                  strokeWidth={2.4}
                  tone="muted"
                />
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
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        height: 36,
                        paddingHorizontal: 10,
                        borderRadius: 7,
                        borderWidth: 1,
                        borderColor: pressed ? th.colors.lineHi : th.colors.line,
                        backgroundColor: th.colors.panel2,
                        opacity: pending !== null && pending !== persona.key ? 0.6 : 1,
                      })}
                    >
                      {pending === persona.key ? <Spinner /> : null}
                      <Text face="mono" size={12}>
                        {personaName(persona.label)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}

          {error ? (
            <Text size={12} tone="redText" accessibilityRole="alert">
              {LOGIN_ERROR_CODES.includes(error)
                ? t(`errors.${error}`)
                : t("errors.unknown", { code: error })}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function DemoButton({
  label,
  onPress,
  icon,
  filled = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  icon?: "reset";
  filled?: boolean;
  testID?: string;
}) {
  const th = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        minHeight: 40,
        borderRadius: th.radii.sm,
        borderWidth: 1,
        borderColor: th.colors.lineHi,
        backgroundColor: filled || pressed ? th.colors.panel2 : "transparent",
        transform: [{ scale: pressed && !th.reducedMotion ? 0.97 : 1 }],
      })}
    >
      {icon ? <Icon name={icon} size={14} strokeWidth={2.4} /> : null}
      <Text size={13} weight={700}>
        {label}
      </Text>
    </Pressable>
  );
}
