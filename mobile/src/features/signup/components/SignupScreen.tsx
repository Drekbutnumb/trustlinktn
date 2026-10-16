/**
 * The sign-up on the phone (website features/signup, drawing signup-desktop.dc.html): one screen
 * per part with a progress bar, in the website's order and words:
 *
 *   Votre numéro -> Le code reçu par SMS -> Votre profil (4 pages) -> the ending
 *
 * Top: back (a step back, never a lost account: back from the profile's first page is the
 * website's "Modifier" the number), the progress bar and "étape n / 3". Then the website's red
 * eyebrow and headline, the open step as a paper card, the steps ahead as dashed strips, and the
 * dev-only demo help. The main action of each screen sits in the footer, above the keyboard.
 * The website's live monitor (the right column, desktop only) has no phone version.
 */
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Animated,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, Text } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { progressOf, PROFILE_PAGES, screenOf, stepNumberOf, type ScreenId } from "../data";
import { endingKind } from "../flow";
import { formatFullPhone } from "../rules";
import { SignupFlowProvider, useSignupFlow } from "../useSignupFlow";
import { STACK_STEPS } from "../web/components/steps/data";
import { CodeStep } from "./CodeStep";
import { DemoHelp } from "./DemoHelp";
import { EndingBody, EndingFooter } from "./Endings";
import { CheckDot, DoneStrip, isolate, NextStrip, NumberDot, Pill, ProgressBar } from "./parts";
import { PhoneFooter, PhoneStep } from "./PhoneStep";
import { ProfileFooter, ProfilePages } from "./ProfilePages";

export function SignupScreen() {
  return (
    <SignupFlowProvider>
      <SignupLayout />
    </SignupFlowProvider>
  );
}

function SignupLayout() {
  const th = useTheme();
  const insets = useSafeAreaInsets();
  const t = useTranslations("signup.stack");
  const tApp = useTranslations("app.signup");
  const { rtl } = useAppLocale();
  const { state, actions, pages } = useSignupFlow();
  const scrollRef = useRef<ScrollView>(null);
  const codeRef = useRef<TextInput>(null);
  const screen = screenOf(state.step, pages.page);
  const number = stepNumberOf(state.step);
  const total = STACK_STEPS.length;
  const meta = number ? t("stepOf", { n: number, total }) : t("finished");

  // A new screen opens at its top.
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [screen]);

  /** One step back; `false` when the sign-up itself should close. */
  const stepBack = useCallback((): boolean => {
    switch (state.step) {
      case "phone":
        return false;
      case "code":
        actions.changeNumber();
        return true;
      case "profile":
        if (pages.page > 0) pages.setPage(pages.page - 1);
        else actions.changeNumber();
        return true;
      case "done":
        router.replace(ROUTES.home as Href);
        return true;
    }
  }, [state.step, pages, actions]);

  const back = useCallback(() => {
    if (stepBack()) return;
    if (router.canGoBack()) router.back();
    else router.replace(ROUTES.home as Href);
  }, [stepBack]);

  // Android's back button and gesture: a step back first.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", stepBack);
    return () => sub.remove();
  }, [stepBack]);

  const footer = footerOf(screen);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: th.colors.bg }} testID="signup-screen">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 8,
          paddingEnd: 16,
          minHeight: 52,
        }}
      >
        <Pressable
          testID="signup-back"
          accessibilityRole="button"
          accessibilityLabel={tApp("back")}
          onPress={back}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed ? th.colors.panel2 : "transparent",
          })}
        >
          <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={20} strokeWidth={2.2} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <ProgressBar value={progressOf(screen)} label={meta} />
        </View>
        <Text face="mono" size={12} weight={600} tone="faint" testID="signup-meta">
          {meta}
        </Text>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: footer ? 24 : insets.bottom + 24,
            gap: 18,
          }}
        >
          <Headline />
          <StepTransition id={screen}>
            <StepCard screen={screen} codeRef={codeRef} />
          </StepTransition>
          <Ahead screen={screen} />
          {screen === "done" ? <Recap /> : null}
          <DemoHelp />
        </ScrollView>

        {footer ? (
          <View
            testID="signup-footer"
            style={{
              paddingHorizontal: 16,
              paddingTop: 10,
              paddingBottom: insets.bottom + 10,
              borderTopWidth: 1,
              borderTopColor: th.colors.line,
              backgroundColor: th.colors.paper,
            }}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function footerOf(screen: ScreenId): ReactNode {
  switch (screen) {
    case "phone":
      return <PhoneFooter />;
    case "code":
      // The code goes by itself at its 6th digit: no button to press.
      return null;
    case "done":
      return <EndingFooter />;
    default:
      return <ProfileFooter />;
  }
}

/** The red eyebrow and the headline of the current step (website step stack). */
function Headline() {
  const th = useTheme();
  const t = useTranslations("signup.stack");
  const { state } = useSignupFlow();
  const ending = state.step === "done" ? state.result : null;
  let headline: ReactNode;
  switch (state.step) {
    case "phone":
      headline = t("headline.phone");
      break;
    case "code":
      headline = t("headline.code");
      break;
    case "profile":
      headline = t("headline.profile");
      break;
    case "done":
      headline =
        ending?.accountType === "store"
          ? t("headline.doneStore")
          : t.rich("headline.doneBuyer", { nickname: ending?.nickname ?? state.fields.nickname, handle: isolate });
      break;
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: th.colors.red }} />
        <Text face="mono" size={12} weight={600} tone="redText" caps>
          {t("eyebrow")}
        </Text>
      </View>
      <Text face="display" size={32} weight={700} lineHeight={36} accessibilityRole="header" testID="signup-headline" style={{ letterSpacing: -0.6 }}>
        {headline}
      </Text>
    </View>
  );
}

/** The open step as the website's "paper" card: number dot, title, page, body. */
function StepCard({ screen, codeRef }: { screen: ScreenId; codeRef: RefObject<TextInput | null> }) {
  const th = useTheme();
  const t = useTranslations("signup.stack");
  const tApp = useTranslations("app.signup");
  const { state, pages } = useSignupFlow();
  const result = state.result;

  let title: string;
  let dot: ReactNode;
  let sub: string | null = null;
  let body: ReactNode;
  switch (screen) {
    case "phone":
      title = t("steps.phone.title");
      dot = <NumberDot n={1} />;
      body = <PhoneStep />;
      break;
    case "code":
      title = t("steps.code.title");
      dot = <NumberDot n={2} />;
      body = <CodeStep inputRef={codeRef} />;
      break;
    case "done":
      title = result ? t(`ending.${endingKind(result.accountType, result.storeKind)}`) : "";
      dot = <CheckDot size={30} />;
      body = <EndingBody />;
      break;
    default:
      title = t("steps.profile.title");
      dot = <NumberDot n={3} />;
      sub = `${tApp(`pages.${screen}`)} · ${pages.page + 1} / ${PROFILE_PAGES.length}`;
      body = <ProfilePages />;
  }

  return (
    <View
      testID={`signup-card-${screen}`}
      style={{
        gap: 18,
        paddingHorizontal: 18,
        paddingTop: 18,
        paddingBottom: 20,
        borderRadius: th.radii.xl,
        borderWidth: 1,
        borderColor: th.colors.line,
        borderTopColor: screen === "done" ? th.colors.okLine : th.colors.accLine,
        backgroundColor: th.colors.paper,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {dot}
        <View style={{ flex: 1, gap: 2 }}>
          <Text face="display" size={20} weight={700} accessibilityRole="header">
            {title}
          </Text>
          {sub ? (
            <Text size={12.5} weight={600} tone="muted" testID="signup-page-name">
              {sub}
            </Text>
          ) : null}
        </View>
      </View>
      {body}
    </View>
  );
}

/** The steps still ahead, as the website's dashed strips (phone and code screens). */
function Ahead({ screen }: { screen: ScreenId }) {
  const t = useTranslations("signup.stack");
  if (screen !== "phone" && screen !== "code") return null;
  const from = screen === "phone" ? 1 : 2;
  return (
    <View style={{ gap: 10 }}>
      {STACK_STEPS.slice(from).map((step, index) => (
        <NextStrip
          key={step.id}
          number={from + index + 1}
          name={t(`steps.${step.id}.name`)}
          hint={t(`steps.${step.id}.hint`)}
        />
      ))}
    </View>
  );
}

/** Once the account exists: the three steps, folded into their green strips. */
function Recap() {
  const t = useTranslations("signup.stack");
  const { state } = useSignupFlow();
  const ending = state.result;
  return (
    <View style={{ gap: 8 }} testID="signup-recap">
      <DoneStrip
        name={t("steps.phone.name")}
        value={isolate(formatFullPhone(state.phone))}
        badge={<Pill icon="lock" label={t("encrypted")} />}
      />
      <DoneStrip name={t("steps.code.name")} value={t("steps.code.done")} />
      <DoneStrip
        name={t("steps.profile.name")}
        value={t.rich("steps.profile.done", {
          nickname: ending?.nickname ?? state.fields.nickname,
          type: ending?.accountType ?? state.accountType,
          handle: isolate,
        })}
      />
    </View>
  );
}

/** A new screen comes in softly (fade and rise), unless the reader asked for less motion. */
function StepTransition({ id, children }: { id: string; children: ReactNode }) {
  const th = useTheme();
  const progress = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    if (th.reducedMotion) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: th.durations.page, useNativeDriver: true }).start();
  }, [id, progress, th.reducedMotion, th.durations.page]);
  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}
