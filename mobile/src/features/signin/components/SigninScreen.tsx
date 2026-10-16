/**
 * The sign-in screen (the website's SigninPage, docs/design/signin-desktop.dc.html) on a phone:
 * its own top row (Retour, the wordmark, language, light / dark), the card (password or SMS
 * code, "Mot de passe oublié", the welcome), "Pas encore de compte ?" and the storage line under
 * it, the big faint crescent behind, the dev-only demo help at the end. The step's main button
 * sits in the footer, above the keyboard.
 *
 * Where it goes after: the `next` path when one was given (a guarded screen sends it), else the
 * screen the visitor came from, else Accueil. Already signed in when it opens: straight there.
 */
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";

import { Crescent } from "@/components/brand";
import { Icon, Screen, Text } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { leaveTarget, methodOf, nextPath, type SigninMethod, type SigninVia } from "../data";
import { useDemoPersonas, useLastMethod, useShake } from "../hooks";
import type { DemoTarget } from "../web/components/sms/types";
import { DemoHelp } from "./DemoHelp";
import { FooterActionContext, FooterButton, useFooterState } from "./FooterAction";
import { ForgotFlow } from "./ForgotFlow";
import { MainView } from "./MainView";
import { SuccessView } from "./SuccessView";
import { TopBar } from "./TopBar";

type Step = "main" | "forgot" | "done";

const NO_DEMO: DemoTarget = { phone: null, fillCode: null };

export function SigninScreen() {
  const t = useTranslations("signin.page");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const params = useLocalSearchParams<{ next?: string | string[] }>();
  const next = nextPath(params.next);
  const { status } = useAuth();
  const [last, saveLast] = useLastMethod();
  const personas = useDemoPersonas();
  const [footer, setFooter] = useFooterState();
  const { offset, shake } = useShake();

  const [screen, setScreen] = useState<Step>("main");
  const [chosen, setChosen] = useState<SigninMethod | null>(null);
  const [via, setVia] = useState<SigninVia>("password");
  const [restored, setRestored] = useState(false);
  const [refused, setRefused] = useState(false);
  const [demo, setDemo] = useState<DemoTarget>(NO_DEMO);
  const [round, setRound] = useState(0);

  const leave = useCallback(() => {
    const target = leaveTarget(next, router.canGoBack());
    if (target.kind === "back") router.back();
    else router.replace(target.href as Href);
  }, [next]);

  // Already signed in when the screen opens: nothing to do here. Only the first known status
  // counts: a sign-in made on this screen shows the welcome first.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || status === "unknown") return;
    arrived.current = true;
    if (status === "signed_in") leave();
  }, [status, leave]);

  const method: SigninMethod = chosen ?? (last === "sms" ? "sms" : "password");

  const onSignedIn = useCallback(
    (how: SigninVia, wasRestored = false) => {
      arrived.current = true;
      saveLast(methodOf(how));
      setVia(how);
      setRestored(wasRestored);
      setRefused(false);
      setScreen("done");
    },
    [saveLast],
  );
  const onDemoTarget = useCallback((target: DemoTarget) => setDemo(target), []);
  const onRefused = useCallback(() => shake(), [shake]);
  const reset = useCallback(() => {
    setScreen("main");
    setChosen(null);
    setRefused(false);
    setDemo(NO_DEMO);
    setRound((n) => n + 1);
  }, []);

  const done = screen === "done";
  const border = done ? theme.colors.green : refused ? theme.colors.accLine : theme.colors.line;

  return (
    <FooterActionContext.Provider value={setFooter}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1, backgroundColor: theme.colors.bg }}
      >
        <Screen
          testID="signin-screen"
          edges={["top", "bottom"]}
          footer={footer && screen !== "done" ? <FooterButton action={footer} /> : undefined}
        >
          {/* The big faint crescent behind the card (the drawing's backdrop). */}
          <View
            pointerEvents="none"
            style={{ position: "absolute", bottom: -150, end: -170, opacity: 0.5 }}
          >
            <Crescent
              size={520}
              fill={theme.colors.red}
              fillOpacity={0.07}
              ring={theme.colors.text}
              mirror={rtl}
            />
          </View>

          <TopBar onBack={leave} />

          <Animated.View
            testID="signin-card"
            style={{
              marginTop: 8,
              borderRadius: theme.radii.xl + 4,
              borderWidth: 1,
              borderColor: border,
              backgroundColor: theme.colors.paper,
              overflow: "hidden",
              transform: [{ translateX: offset }],
            }}
          >
            {/* The green wash once signed in, the top sheen, the pale crescent in the corner. */}
            {done ? (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  start: 0,
                  end: 0,
                  backgroundColor: theme.colors.greenBg,
                }}
              />
            ) : null}
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                start: 18,
                end: 18,
                height: 1,
                backgroundColor: theme.colors.hi,
              }}
            />
            <View pointerEvents="none" style={{ position: "absolute", bottom: -40, end: -34 }}>
              <Crescent size={150} fill={theme.colors.text} fillOpacity={0.035} mirror={rtl} />
            </View>
            <View key={round} style={{ paddingHorizontal: 20, paddingVertical: 28, gap: 22 }}>
              {screen === "main" ? (
                <MainView
                  method={method}
                  last={last}
                  onMethod={setChosen}
                  onSignedIn={onSignedIn}
                  onForgot={() => setScreen("forgot")}
                  onDemoTarget={onDemoTarget}
                  onRefused={onRefused}
                  onErrorShown={setRefused}
                />
              ) : screen === "forgot" ? (
                <ForgotFlow
                  onSignedIn={() => onSignedIn("reset")}
                  onBack={() => setScreen("main")}
                  onDemoTarget={onDemoTarget}
                />
              ) : (
                <SuccessView
                  via={via}
                  restored={restored}
                  goesBack={next !== null || router.canGoBack()}
                  onDone={leave}
                />
              )}
            </View>
          </Animated.View>

          {screen === "main" ? (
            <View
              testID="no-account-line"
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <Text size={14.5} tone="muted">
                {t("noAccount")}
              </Text>
              <Pressable
                testID="sign-up"
                accessibilityRole="link"
                onPress={() =>
                  router.push(
                    (next
                      ? `${ROUTES.signUp}?next=${encodeURIComponent(next)}`
                      : ROUTES.signUp) as Href,
                  )
                }
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  minHeight: 44,
                  paddingHorizontal: 12,
                  borderRadius: theme.radii.md,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Text size={14.5} weight={700} tone="redText">
                  {t("signUp")}
                </Text>
                <Icon
                  name={rtl ? "arrowLeft" : "arrowRight"}
                  size={14}
                  strokeWidth={2.4}
                  tone="redText"
                />
              </Pressable>
            </View>
          ) : null}

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              paddingHorizontal: 8,
            }}
          >
            <Icon name="lock" size={12} strokeWidth={2.4} tone="faint" />
            <Text size={12} tone="faint" align="center" style={{ flexShrink: 1 }}>
              {t("storage")}
            </Text>
          </View>

          {personas && screen !== "done" ? (
            <DemoHelp
              personas={personas}
              phone={demo.phone}
              onFillCode={demo.fillCode ?? undefined}
              onReset={reset}
              onSignedIn={leave}
            />
          ) : null}
        </Screen>
      </KeyboardAvoidingView>
    </FooterActionContext.Provider>
  );
}
