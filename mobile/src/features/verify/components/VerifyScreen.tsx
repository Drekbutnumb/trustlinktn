import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";

import { Button, Screen, Text } from "@/components/ui";
import { TitleActions } from "@/features/shell";
import {
  ApiError,
  lookupPhone,
  lookupStore,
  useMe,
  type PhoneLookup,
  type StoreLookup,
} from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { MIN_SCAN_MS, pastedText, targetOf } from "../data";
import { Idle } from "./Idle";
import { useMyChecks } from "./MyChecks";
import { PhoneReport } from "./PhoneReport";
import { ScanSteps } from "./ScanSteps";
import { SearchBox } from "./SearchBox";
import { StoreReport } from "./StoreReport";

export type VerifyState =
  | { step: "idle" }
  | { step: "words" }
  | { step: "scanning"; kind: "store" | "phone" }
  | { step: "store"; result: StoreLookup; input: string }
  | { step: "phone"; result: PhoneLookup }
  | { step: "unresolved"; input: string }
  | { step: "signIn" }
  | { step: "error"; code: string };

/**
 * "Vérifier" (docs/design/verify-desktop.dc.html; website frontend/src/features/verify): a store
 * link or a number in the big box, the scan in place, then the report as cards. A store's report is
 * public (its link may come in `q`, from home's box or a shared link, and may be shared); a
 * number's report is private, signed in, and never travels in a link: a number that arrives in `q`
 * is taken out of the route at once.
 */
export function VerifyScreen() {
  const t = useTranslations("verify");
  const theme = useTheme();
  const { isSignedIn } = useMe();
  const params = useLocalSearchParams<{ q?: string | string[] }>();
  const q = Array.isArray(params.q) ? params.q[0] : params.q;
  const [state, setState] = useState<VerifyState>({ step: "idle" });
  const [input, setInput] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const lastRun = useRef("");
  const seq = useRef(0);
  const { checks, reload: reloadChecks, forget } = useMyChecks(isSignedIn);

  const run = useCallback(async (raw: string) => {
    const target = targetOf(raw);
    if (target === null || target === "words") {
      seq.current += 1;
      setState({ step: target === null ? "idle" : "words" });
      return;
    }
    const id = ++seq.current;
    lastRun.current = raw;
    setState({ step: "scanning", kind: target.kind });
    const wait = new Promise((r) => setTimeout(r, MIN_SCAN_MS));
    let next: VerifyState;
    try {
      if (target.kind === "phone") {
        next = { step: "phone", result: await lookupPhone(target.value) };
      } else {
        const result = await lookupStore(target.value);
        next = result.link_unresolved
          ? { step: "unresolved", input: target.value }
          : { step: "store", result, input: target.value };
      }
    } catch (error) {
      next =
        error instanceof ApiError && error.status === 401
          ? { step: "signIn" }
          : { step: "error", code: error instanceof ApiError ? error.code : "network_error" };
    }
    await wait;
    if (id !== seq.current) return; // a newer check started meanwhile
    setState(next);
    if (Platform.OS !== "web") {
      void Haptics.notificationAsync(
        next.step === "error"
          ? Haptics.NotificationFeedbackType.Error
          : Haptics.NotificationFeedbackType.Success,
      );
    }
  }, []);

  // `q` (home's box, a shared link) runs on arrival, then leaves the route: a number never stays
  // in it, and the same link sent again runs again.
  useEffect(() => {
    if (!q) return;
    const timer = setTimeout(() => {
      const shown = pastedText(q);
      setInput(shown);
      void run(shown);
      router.setParams({ q: undefined });
    }, 0);
    return () => clearTimeout(timer);
  }, [q, run]);

  // back to the start: the reader's checks may have changed with the last report
  useEffect(() => {
    if (state.step === "idle") void reloadChecks();
  }, [state.step, reloadChecks]);

  // signed in from the gate: the number is checked again (kept in memory only, never in a link)
  useEffect(() => {
    if (isSignedIn && state.step === "signIn" && lastRun.current) void run(lastRun.current);
  }, [isSignedIn, state.step, run]);

  const onChange = (value: string) => {
    setInput(value);
    if (!value.trim() && state.step !== "scanning") setState({ step: "idle" });
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      if (state.step === "idle" || state.step === "words") await reloadChecks();
      else if (lastRun.current && state.step !== "scanning") await run(lastRun.current);
    } finally {
      setRefreshing(false);
    }
  };

  const fileClaim = () =>
    router.push(
      (isSignedIn
        ? { pathname: "/claim", params: { about: "store" } }
        : { pathname: ROUTES.signIn, params: { next: ROUTES.check } }) as Href,
    );

  return (
    <Screen
      title={t("title")}
      testID="verify-screen"
      // the website's title row: the assistant, then the bell (an account) or the preferences
      titleEnd={<TitleActions id="check" />}
      onRefresh={() => void refresh()}
      refreshing={refreshing}
      footer={
        state.step === "store" ? (
          <View style={{ gap: 8 }}>
            <Text size={12.5} tone="muted" numberOfLines={2}>
              {t("report.actionsLine")}
            </Text>
            <Button
              testID="verify-file"
              label={t("report.file")}
              block
              size="lg"
              onPress={fileClaim}
            />
          </View>
        ) : undefined
      }
    >
      <Text size={14} tone="muted" style={{ marginTop: -8 }}>
        {t("lead")}
      </Text>
      <SearchBox
        value={input}
        onChange={onChange}
        onRun={(text) => {
          setInput(text);
          void run(text);
        }}
        busy={state.step === "scanning"}
      />
      {state.step === "scanning" ? <ScanSteps kind={state.kind} /> : null}
      {state.step === "words" ? (
        <Text size={14} tone="muted" testID="verify-words">
          {t("words")}
        </Text>
      ) : null}
      {state.step === "unresolved" ? (
        <View
          testID="verify-unresolved"
          style={{
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.line,
            borderRadius: theme.radii.md,
            paddingHorizontal: 14,
            paddingVertical: 12,
          }}
        >
          <Text size={14} tone="muted" lineHeight={21}>
            {t("unresolved")}
          </Text>
        </View>
      ) : null}
      {state.step === "error" ? (
        <Text size={14} tone="redText" accessibilityRole="alert" testID="verify-error">
          {state.code === "rate_limited" ? t("errors.rateLimited") : t("errors.generic")}
        </Text>
      ) : null}
      {state.step === "store" ? (
        <StoreReport key={state.input} result={state.result} input={state.input} />
      ) : null}
      {state.step === "phone" ? <PhoneReport result={state.result} /> : null}
      {state.step === "signIn" ? <PhoneReport result={null} /> : null}
      {state.step === "idle" || state.step === "words" ? (
        <Idle
          checks={checks}
          onOpen={(link) => {
            setInput(link);
            void run(link);
          }}
          onForget={(id) => void forget(id)}
        />
      ) : null}
    </Screen>
  );
}
