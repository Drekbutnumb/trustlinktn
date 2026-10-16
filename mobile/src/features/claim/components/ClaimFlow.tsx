import * as Haptics from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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
  Sheet,
  Skeleton,
  StepBar,
  Text,
  Title,
  useToast,
} from "@/components/ui";
import { useMe, type Me } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { disputeHref, ROUTES } from "@/lib/routes";
import { takeSharedFiles } from "@/lib/share";
import { useTheme } from "@/theme";

import { hoursLeft, STEPS, stepDone, type StepId } from "../data";
import { useClaimForm, type ClaimForm } from "../hooks/useClaimForm";
import { MaskScreen } from "./MaskScreen";
import { ProofsStep } from "./ProofsStep";
import { ReviewStep } from "./ReviewStep";
import { SentView } from "./SentView";
import { StoryStep } from "./StoryStep";
import { WhoStep } from "./WhoStep";

const PARAMS = ["about", "direction", "order", "draft", "related"] as const;
type Params = Partial<Record<(typeof PARAMS)[number], string | string[]>>;

/**
 * "Déposer une réclamation" on the phone (docs/design/claim-desktop.dc.html, the website's claim
 * window): one step per screen with a progress bar (who, what happened, the proofs, before sending),
 * the main action fixed at the bottom, the draft kept on the account while writing, the masking of a
 * screenshot in place of the form, the sent state. In the Réclamer tab and at `/disputes/new`
 * (`?about=`, `?direction=`, `?order=`, `?draft=`, `?related=`, as on the website). Files shared to
 * the app ("Partager vers TrustLinkTN": a screenshot, a receipt) wait for the next flow that opens
 * and go into its proofs (src/lib/share), after the sign-in when there was none.
 */
export function ClaimFlow({ inTab = false }: { inTab?: boolean }) {
  const t = useTranslations("claim");
  const tErr = useTranslations("errors.codes");
  const tShell = useTranslations("shell.guest");
  const { me, loading } = useMe();
  // a fresh flow after sending or closing (the tab stays mounted); the address only counts once
  const [round, setRound] = useState(0);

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
  return (
    <Flow
      key={`${me.id}:${round}`}
      me={me}
      inTab={inTab}
      fresh={round > 0}
      onRestart={() => setRound((r) => r + 1)}
    />
  );
}

function Flow({
  me,
  inTab,
  fresh,
  onRestart,
}: {
  me: Me;
  inTab: boolean;
  /** Started again after a claim went or the flow was closed: the address is not read again. */
  fresh: boolean;
  onRestart: () => void;
}) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const theme = useTheme();
  const raw = useLocalSearchParams<Params>();
  const [params] = useState(() =>
    Object.fromEntries(
      PARAMS.map((k) => {
        const v = fresh ? undefined : raw[k];
        return [k, typeof v === "string" && v ? v : null];
      }),
    ),
  );
  const form = useClaimForm({ verifiedStore: me.verified_store ?? false, params });
  const toast = useToast();
  const [index, setIndex] = useState(0);

  // files shared to the app: into this flow's proofs, once (they upload while she fills step 1)
  const takeShared = useRef(() => {});
  useEffect(() => {
    takeShared.current = () => {
      const shared = takeSharedFiles();
      if (shared.length === 0) return;
      void form.addFiles(shared, null);
      toast.show(tApp("sharedAdded", { n: shared.length }));
    };
  });
  useEffect(() => {
    takeShared.current();
  }, []);
  const [masking, setMasking] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const step = STEPS[index];
  const scroll = useRef<ScrollView>(null);
  const [fade] = useState(() => new Animated.Value(1));

  const maskingIndex = masking ? form.proofs.findIndex((p) => p.key === masking) : -1;
  const maskingProof = maskingIndex >= 0 ? form.proofs[maskingIndex] : null;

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

  const leave = useCallback(() => {
    if (inTab) {
      router.push(ROUTES.disputes as Href);
      onRestart();
    } else if (router.canGoBack()) router.back();
    else router.replace(ROUTES.disputes as Href);
  }, [inTab, onRestart]);

  const askClose = useCallback(() => {
    if (form.sent || !form.worthKeeping) leave();
    else setClosing(true);
  }, [form.sent, form.worthKeeping, leave]);

  // Android's back: the previous step first, then "Garder le brouillon ?" when there is something.
  const back = useRef({ index, askClose, masking, sent: form.sent, worth: form.worthKeeping });
  useEffect(() => {
    back.current = { index, askClose, masking, sent: form.sent, worth: form.worthKeeping };
  });
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        const s = back.current;
        // the masking screen saves and goes back by itself
        if (s.masking) return false;
        if (s.sent) return false;
        if (s.index > 0) {
          setIndex((i) => Math.max(0, i - 1));
          return true;
        }
        if (s.worth) {
          s.askClose();
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, []),
  );

  const go = (to: StepId) => setIndex(STEPS.indexOf(to));

  const next = async () => {
    // A link or a number typed but not confirmed yet: confirm it on the way.
    const typed = form.about !== "company" || form.companyTarget === "agent";
    if (step === "who" && !form.target && typed && form.targetInput.trim()) {
      const ok = await form.confirmTarget();
      if (!ok) return;
    }
    setIndex((i) => Math.min(STEPS.length - 1, i + 1));
  };

  const send = async () => {
    const out = await form.send();
    if (Platform.OS === "web") return;
    void Haptics.notificationAsync(
      out ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    );
  };

  const openSent = () => {
    if (!form.sent) return;
    const href = disputeHref(form.sent.id) as Href;
    if (inTab) {
      router.push(href);
      onRestart();
    } else router.replace(href);
  };
  const closeSent = () => {
    if (inTab) {
      router.push(ROUTES.disputes as Href);
      onRestart();
    } else router.replace(ROUTES.disputes as Href);
  };

  const stepTitle = (s: StepId) =>
    s === "who"
      ? t("who.title")
      : s === "story"
        ? t("story.title")
        : s === "proofs"
          ? t("proofs.title")
          : t("before.title");
  const proofsSummary =
    t("proofs.summary", { n: form.proofs.length }) +
    (form.toMask > 0
      ? ` · ${t("proofs.toMaskSummary", { n: form.toMask })}`
      : form.checkState("required") !== "ok" && form.proofs.length > 0
        ? ` · ${t("proofs.missingSummary")}`
        : "");
  const summary =
    step === "who"
      ? (form.targetName ?? undefined)
      : step === "proofs"
        ? proofsSummary
        : step === "review"
          ? form.consent
            ? t("before.done")
            : t("before.todo")
          : undefined;
  const summaryWarn =
    step === "proofs" &&
    form.proofs.length > 0 &&
    (form.toMask > 0 || form.checkState("required") !== "ok");
  const done = stepDone(step, form.checks);
  const hours = hoursLeft(form.counts?.limit_resets_in_seconds);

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
              {form.targetName ? (
                <Text size={12.5} tone="muted" numberOfLines={1}>
                  {t("about", { name: form.targetName })}
                </Text>
              ) : null}
            </View>
            <Pressable
              testID="claim-close"
              accessibilityRole="button"
              accessibilityLabel={t("close")}
              onPress={askClose}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="close" size={17} tone="muted" />
            </Pressable>
          </View>
          {!form.sent && !maskingProof ? (
            <>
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
            </>
          ) : null}
        </View>

        {form.blocked && !form.sent ? (
          <View
            accessibilityRole="alert"
            testID="claim-limit"
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 10,
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line,
              backgroundColor: theme.colors.warnBg,
            }}
          >
            <Icon name="clock" size={16} tone="warnText" strokeWidth={2.4} />
            <Text size={13.5} style={{ flex: 1 }}>
              <Text size={13.5} weight={700}>
                {t("limit.title", {
                  n: form.counts?.filed_today ?? form.counts?.claims_per_user_per_day ?? 0,
                })}
              </Text>
              {` ${hours !== null ? t("limit.noteHours", { h: hours }) : t("limit.note")}`}
            </Text>
          </View>
        ) : null}

        {form.sent ? (
          <>
            <SentView
              filed={form.sent}
              isPrivate={form.isPrivate}
              privateSet={form.privateSet}
              party={form.party}
              days={form.days}
            />
            <FooterBar>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button
                  label={t("sent.close")}
                  variant="outline"
                  size="lg"
                  haptic={false}
                  onPress={closeSent}
                />
                <Button
                  testID="claim-open-dispute"
                  label={t("sent.open")}
                  iconEnd="arrowRight"
                  size="lg"
                  onPress={openSent}
                  style={{ flex: 1 }}
                />
              </View>
            </FooterBar>
          </>
        ) : maskingProof ? (
          <MaskScreen
            key={maskingProof.key}
            proof={maskingProof}
            n={maskingIndex + 1}
            isPrivate={form.isPrivate}
            onDone={async (boxes) => {
              await form.saveMasks(maskingProof.key, boxes);
              setMasking(null);
            }}
          />
        ) : (
          <>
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
                  <Text
                    size={13}
                    weight={summaryWarn ? 700 : 400}
                    tone={summaryWarn ? "warnText" : "muted"}
                    numberOfLines={2}
                    style={{ marginTop: -8 }}
                  >
                    {summary}
                  </Text>
                ) : null}
                {step === "who" ? (
                  <WhoStep form={form} />
                ) : step === "story" ? (
                  <StoryStep form={form} onGo={go} />
                ) : step === "proofs" ? (
                  <ProofsStep form={form} onMask={setMasking} />
                ) : (
                  <ReviewStep form={form} onGo={go} />
                )}
              </Animated.View>
            </ScrollView>

            <Footer
              form={form}
              step={step}
              index={index}
              onBack={() => setIndex((i) => Math.max(0, i - 1))}
              onNext={() => void next()}
              onSend={() => void send()}
            />
          </>
        )}
      </KeyboardAvoidingView>

      <Sheet
        open={closing && !form.sent}
        onClose={() => setClosing(false)}
        title={t("closing.title")}
        testID="claim-closing"
        footer={
          <View style={{ gap: 10, paddingBottom: 6 }}>
            <Button
              testID="claim-closing-keep"
              label={t("closing.keep")}
              size="lg"
              block
              onPress={async () => {
                setClosing(false);
                await form.keepDraft();
                leave();
              }}
            />
            <Button
              testID="claim-closing-drop"
              label={t("closing.drop")}
              variant="outline"
              size="lg"
              block
              haptic={false}
              onPress={async () => {
                setClosing(false);
                await form.dropDraft();
                leave();
              }}
            />
            <Button
              testID="claim-closing-stay"
              label={t("closing.stay")}
              variant="ghost"
              size="lg"
              block
              haptic={false}
              onPress={() => setClosing(false)}
            />
          </View>
        }
      >
        <Text size={14} tone="textSoft">
          {t("closing.note")}
        </Text>
      </Sheet>
    </SafeAreaView>
  );
}

function FooterBar({ children }: { children: ReactNode }) {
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
      {children}
    </View>
  );
}

/** The sticky bottom: back / continue, then on the last screen the readiness and "Envoyer". */
function Footer({
  form,
  step,
  index,
  onBack,
  onNext,
  onSend,
}: {
  form: ClaimForm;
  step: StepId;
  index: number;
  onBack: () => void;
  onNext: () => void;
  onSend: () => void;
}) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const theme = useTheme();
  const footText = form.blocked
    ? t("limit.short")
    : form.sendable
      ? t("allReady")
      : t("ready", { n: form.okChecks, of: form.checks.length });
  return (
    <FooterBar>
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
            <Text size={12.5} weight={700} testID="claim-ready">
              {footText}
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
                  backgroundColor: form.isPrivate ? theme.colors.lineHi : theme.colors.warnText,
                }}
              />
              <Text size={12.5} tone="muted" style={{ flex: 1 }}>
                {form.isPrivate ? t("sendNotePrivate") : t("sendNote")}
              </Text>
            </View>
          )}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              label={tApp("back")}
              variant="outline"
              size="lg"
              onPress={onBack}
              haptic={false}
            />
            <Button
              testID="claim-send"
              label={t("send")}
              iconEnd="arrowRight"
              size="lg"
              loading={form.busy}
              disabled={!form.sendable || form.busy}
              onPress={onSend}
              haptic={false}
              style={{ flex: 1 }}
            />
          </View>
        </>
      ) : (
        <View style={{ flexDirection: "row", gap: 10 }}>
          {index > 0 ? (
            <Button
              label={tApp("back")}
              variant="outline"
              size="lg"
              onPress={onBack}
              haptic={false}
            />
          ) : null}
          <Button
            testID="claim-next"
            label={tApp("next")}
            iconEnd="arrowRight"
            size="lg"
            loading={step === "who" && form.resolving}
            onPress={onNext}
            style={{ flex: 1 }}
          />
        </View>
      )}
    </FooterBar>
  );
}
