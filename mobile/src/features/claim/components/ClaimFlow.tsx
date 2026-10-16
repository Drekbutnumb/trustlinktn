import * as Haptics from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  Button,
  EmptyState,
  Icon,
  Label,
  Screen,
  Skeleton,
  StepBar,
  Text,
  Title,
  useToast,
} from "@/components/ui";
import { useMe, type Me } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { disputeHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { STEPS, stepDone, type StepId } from "../data";
import { useClaimForm, type ClaimForm } from "../hooks/useClaimForm";
import { ProofsStep } from "./ProofsStep";
import { ReviewStep } from "./ReviewStep";
import { StoryStep } from "./StoryStep";
import { WhoStep } from "./WhoStep";

/**
 * "Déposer une réclamation" on the phone (docs/design/claim-desktop.dc.html, the website's claim
 * window): one step per screen with a progress bar (who, what happened, the proofs, before sending),
 * the main action fixed at the bottom, the draft kept on the account while writing. In the Réclamer
 * tab and at `/disputes/new` (`?about=`, `?draft=` as on the website).
 */
export function ClaimFlow({ inTab = false }: { inTab?: boolean }) {
  const t = useTranslations("claim");
  const tErr = useTranslations("errors.codes");
  const tShell = useTranslations("shell.guest");
  const { me, loading } = useMe();

  if (loading) {
    return (
      <Screen title={t("title")} edges={inTab ? ["top"] : ["top", "bottom"]}>
        <Skeleton height={56} />
        <Skeleton height={56} />
        <Skeleton height={56} />
      </Screen>
    );
  }
  if (!me) {
    return (
      <Screen title={t("title")} edges={inTab ? ["top"] : ["top", "bottom"]} testID="claim-guest">
        <EmptyState
          icon="padlock"
          title={tErr("unauthorized")}
          action={
            <Button
              label={tShell("signIn")}
              onPress={() =>
                router.push(`${ROUTES.signIn}?next=${encodeURIComponent(ROUTES.newClaim)}` as Href)
              }
            />
          }
        />
      </Screen>
    );
  }
  return <Flow key={me.id} me={me} inTab={inTab} />;
}

function Flow({ me, inTab }: { me: Me; inTab: boolean }) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const theme = useTheme();
  const toast = useToast();
  const params = useLocalSearchParams<{ about?: string; draft?: string }>();
  const form = useClaimForm({
    verifiedStore: me.verified_store ?? false,
    startAbout: typeof params.about === "string" ? params.about : null,
    resumeId: typeof params.draft === "string" && params.draft ? params.draft : null,
  });
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const scroll = useRef<ScrollView>(null);
  const [fade] = useState(() => new Animated.Value(1));

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (theme.reducedMotion) {
      fade.setValue(1);
      return;
    }
    fade.setValue(0);
    Animated.timing(fade, {
      toValue: 1,
      duration: theme.durations.base,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [index, fade, theme.reducedMotion, theme.durations.base]);

  // Android's back button goes to the previous step first.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (index === 0) return false;
        setIndex((i) => Math.max(0, i - 1));
        return true;
      });
      return () => sub.remove();
    }, [index]),
  );

  const go = (to: StepId) => setIndex(STEPS.indexOf(to));

  const next = async () => {
    // A link or a number typed but not confirmed yet: confirm it on the way.
    if (step === "who" && form.about !== "company" && form.targetInput.trim() && !form.target) {
      const ok = await form.resolveTarget();
      if (!ok) return;
    }
    setIndex((i) => Math.min(STEPS.length - 1, i + 1));
  };

  const close = () => {
    if (!inTab && router.canGoBack()) router.back();
    else router.push(ROUTES.disputes as Href);
  };

  const send = async () => {
    const id = await form.send();
    const native = Platform.OS !== "web";
    if (!id) {
      if (native) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (native) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    toast.show(tApp("sent"), "success");
    form.reset();
    setIndex(0);
    if (inTab) router.push(disputeHref(id) as Href);
    else router.replace(disputeHref(id) as Href);
  };

  const stepTitle = (s: StepId) =>
    s === "who"
      ? t("who.title")
      : s === "story"
        ? t("story.title")
        : s === "proofs"
          ? t("proofs.title")
          : tApp("reviewTitle");
  const summary =
    step === "who"
      ? form.target?.label
      : step === "proofs"
        ? t("proofs.summary", { n: form.proofs.length })
        : undefined;
  const done = stepDone(step, form.checks);
  const ok = form.checks.filter((c) => c.state === "ok").length;

  return (
    <SafeAreaView
      edges={inTab ? ["top"] : ["top", "bottom"]}
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      testID="claim-flow"
    >
      {/* Android draws edge to edge (the window no longer resizes for the keyboard): pad there too. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {/* the window's head: title, who it is about, the draft, close */}
        <View
          style={{
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 10,
            gap: 10,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line2,
            backgroundColor: theme.colors.paper,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: theme.colors.red,
              }}
            >
              <Icon name="plus" size={16} tone="onRed" strokeWidth={2.6} />
            </View>
            <View style={{ flex: 1 }}>
              <Title size={18} accessibilityRole="header" numberOfLines={1}>
                {t("title")}
              </Title>
              {form.target ? (
                <Text size={12.5} tone="muted" numberOfLines={1}>
                  {t("about", { name: form.target.label })}
                </Text>
              ) : null}
            </View>
            <Pressable
              testID="claim-close"
              accessibilityRole="button"
              accessibilityLabel={t("close")}
              onPress={close}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="close" size={17} tone="muted" />
            </Pressable>
          </View>
          <StepBar
            steps={STEPS}
            current={index}
            done={(i) => stepDone(STEPS[i], form.checks)}
            onPick={setIndex}
            labels={(i) =>
              `${tApp("step", { n: i + 1, of: STEPS.length })} · ${stepTitle(STEPS[i])}`
            }
            testIDPrefix="claim-step"
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Label style={{ flex: 1 }} numberOfLines={1}>
              {tApp("step", { n: index + 1, of: STEPS.length })}
            </Label>
            {form.saved ? (
              <Text size={11.5} tone="green" numberOfLines={1} testID="claim-saved">
                {`● ${t("saved")}`}
              </Text>
            ) : null}
          </View>
        </View>

        <ScrollView
          ref={scroll}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 28 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <Animated.View
            style={{
              gap: 16,
              opacity: fade,
              transform: [
                { translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) },
              ],
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  borderWidth: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  borderColor: done ? theme.colors.green : theme.colors.redText,
                  backgroundColor: done ? theme.colors.green : "transparent",
                }}
              >
                <Text size={13} weight={700} tone={done ? "bg" : "redText"}>
                  {done ? "✓" : String(index + 1)}
                </Text>
              </View>
              <Title size={21} style={{ flex: 1 }} accessibilityRole="header">
                {stepTitle(step)}
              </Title>
            </View>
            {summary ? (
              <Text size={13} tone="muted" numberOfLines={1} style={{ marginTop: -8 }}>
                {summary}
              </Text>
            ) : null}
            <StepBody step={step} form={form} onGo={go} />
          </Animated.View>
        </ScrollView>

        <Footer
          form={form}
          step={step}
          index={index}
          ok={ok}
          onBack={() => setIndex((i) => Math.max(0, i - 1))}
          onNext={() => void next()}
          onSend={() => void send()}
          backLabel={tApp("back")}
          nextLabel={tApp("next")}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function StepBody({
  step,
  form,
  onGo,
}: {
  step: StepId;
  form: ClaimForm;
  onGo: (s: StepId) => void;
}) {
  switch (step) {
    case "who":
      return <WhoStep form={form} />;
    case "story":
      return <StoryStep form={form} />;
    case "proofs":
      return <ProofsStep form={form} />;
    case "review":
      return <ReviewStep form={form} onGo={onGo} />;
  }
}

/** The sticky bottom: back / continue, then on the last screen the readiness and "Envoyer". */
function Footer({
  form,
  step,
  index,
  ok,
  onBack,
  onNext,
  onSend,
  backLabel,
  nextLabel,
}: {
  form: ClaimForm;
  step: StepId;
  index: number;
  ok: number;
  onBack: () => void;
  onNext: () => void;
  onSend: () => void;
  backLabel: string;
  nextLabel: string;
}) {
  const t = useTranslations("claim");
  const theme = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 10,
        gap: 10,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
        backgroundColor: theme.colors.paper,
      }}
    >
      {step === "review" ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{ flexDirection: "row", gap: 3 }}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {form.checks.map((c) => (
                <View
                  key={c.key}
                  style={{
                    width: 14,
                    height: 4,
                    borderRadius: theme.radii.bar,
                    backgroundColor: c.state === "ok" ? theme.colors.green : theme.colors.lineHi,
                  }}
                />
              ))}
            </View>
            <Text size={12.5} weight={700}>
              {t("ready", { n: ok, of: form.checks.length })}
            </Text>
          </View>
          {form.error ? (
            <Text size={12.5} tone="redText" accessibilityRole="alert" testID="claim-error">
              {form.error}
            </Text>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  marginTop: 6,
                  backgroundColor: theme.colors.warnText,
                }}
              />
              <Text size={12.5} tone="muted" style={{ flex: 1 }}>
                {t("sendNote")}
              </Text>
            </View>
          )}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button label={backLabel} variant="outline" size="lg" onPress={onBack} haptic={false} />
            <Button
              testID="claim-send"
              label={t("send")}
              iconEnd="arrowRight"
              size="lg"
              loading={form.busy}
              disabled={!form.ready || form.busy}
              onPress={onSend}
              haptic={false}
              style={{ flex: 1 }}
            />
          </View>
        </>
      ) : (
        <View style={{ flexDirection: "row", gap: 10 }}>
          {index > 0 ? (
            <Button label={backLabel} variant="outline" size="lg" onPress={onBack} haptic={false} />
          ) : null}
          <Button
            testID="claim-next"
            label={nextLabel}
            iconEnd="arrowRight"
            size="lg"
            loading={step === "who" && form.resolving}
            onPress={onNext}
            style={{ flex: 1 }}
          />
        </View>
      )}
    </View>
  );
}
