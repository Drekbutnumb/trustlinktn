import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, TextInput, View } from "react-native";

import { Button, Screen, Text, useToast } from "@/components/ui";
import { TitleActions } from "@/features/shell";
import {
  ApiError,
  lookupPhone,
  lookupStore,
  useMe,
  useReference,
  type PhoneLookup,
  type StoreLookup,
} from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { OFFLINE_KEYS, useStartedOffline, withOffline } from "@/lib/offline";
import { OfflineBand } from "@/lib/offline/OfflineBand";
import { ROUTES, RECEIPT_PARAM, addReceiptHref, deliveryCompanyHref } from "@/lib/routes";

import {
  followsStore,
  MIN_SCAN_MS,
  matchCarriers,
  pastedText,
  phoneAction,
  recentStores,
  reportLink,
  searchFolded,
  storeName,
  stripOf,
  targetOf,
  type StripStep,
  type UnresolvedWhy,
} from "../data";
import { Idle } from "./Idle";
import { LinkUnresolved } from "./ListingLink";
import { useMyChecks } from "./MyChecks";
import { PhoneReport } from "./PhoneReport";
import { ReceiptSheet } from "./ReceiptSheet";
import { ScanBar } from "./ScanBar";
import { ScanSteps } from "./ScanSteps";
import { SearchBox } from "./SearchBox";
import { StoreReport } from "./StoreReport";

export type VerifyState =
  | { step: "idle" }
  | { step: "words" }
  | { step: "scanning"; kind: "store" | "phone"; target: string }
  | { step: "store"; result: StoreLookup; input: string; offlineAt: number | null }
  | { step: "phone"; result: PhoneLookup }
  | { step: "unresolved"; input: string; why: UnresolvedWhy | null }
  | { step: "signIn" }
  | { step: "error"; code: string };

function keptReport(result: StoreLookup): StoreLookup | undefined {
  if (result.link_unresolved || !result.store) return undefined;
  if (result.buyer_report || result.delivery_agent_report) return undefined;
  return result;
}

function stripStep(state: VerifyState): StripStep {
  return state.step === "phone"
    ? { step: "phone", display: state.result.display }
    : state.step === "store"
      ? { step: "store", input: state.input }
      : state;
}

export function VerifyScreen() {
  const t = useTranslations("verify");
  const tApp = useTranslations("app.verify");
  const toast = useToast();
  const { me, isSignedIn } = useMe();
  const startedOffline = useStartedOffline();
  const reference = useReference();
  const params = useLocalSearchParams<{ q?: string | string[]; receipt?: string | string[] }>();
  const q = Array.isArray(params.q) ? params.q[0] : params.q;
  const receiptParam = Array.isArray(params.receipt) ? params.receipt[0] : params.receipt;
  const [state, setState] = useState<VerifyState>({ step: "idle" });
  const [input, setInput] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<"auto" | "open" | "closed">("auto");
  const box = useRef<TextInput>(null);
  const focusBox = useRef(false);
  const lastRun = useRef("");
  const seq = useRef(0);
  const {
    checks,
    offlineAt: checksOfflineAt,
    reload: reloadChecks,
    forget,
  } = useMyChecks(isSignedIn || startedOffline);
  const recent = useMemo(() => recentStores(checks), [checks]);
  const verifiedStore = me?.verified_store ?? false;

  const run = useCallback(async (raw: string) => {
    const target = targetOf(raw);
    if (target === null || target === "words") {
      seq.current += 1;
      setState({ step: target === null ? "idle" : "words" });
      return;
    }
    const id = ++seq.current;
    lastRun.current = raw;
    setReceipt("auto");
    setState({
      step: "scanning",
      kind: target.kind,
      target: target.kind === "store" ? target.value : "",
    });
    const wait = new Promise((r) => setTimeout(r, MIN_SCAN_MS));
    let next: VerifyState;
    try {
      if (target.kind === "phone") {
        next = { step: "phone", result: await lookupPhone(target.value) };
      } else {
        const { value: result, offlineAt } = await withOffline(
          OFFLINE_KEYS.report(target.value),
          () => lookupStore(target.value),
          keptReport,
        );
        next = result.link_unresolved
          ? { step: "unresolved", input: target.value, why: result.unresolved ?? null }
          : { step: "store", result, input: target.value, offlineAt };
      }
    } catch (error) {
      next =
        error instanceof ApiError && error.status === 401
          ? { step: "signIn" }
          : { step: "error", code: error instanceof ApiError ? error.code : "network_error" };
    }
    await wait;
    if (id !== seq.current) return;
    setState(next);
    if (Platform.OS !== "web") {
      void Haptics.notificationAsync(
        next.step === "error"
          ? Haptics.NotificationFeedbackType.Error
          : Haptics.NotificationFeedbackType.Success,
      );
    }
  }, []);

  useEffect(() => {
    if (!q) return;
    const withReceipt = receiptParam === "1";
    const timer = setTimeout(() => {
      const shown = pastedText(q);
      setInput(shown);
      setReceiptFor(withReceipt ? shown.trim() : null);
      void run(shown);
      router.setParams({ q: undefined, [RECEIPT_PARAM]: undefined });
    }, 0);
    return () => clearTimeout(timer);
  }, [q, receiptParam, run]);

  const wasIdle = useRef(true);
  useEffect(() => {
    const idle = state.step === "idle";
    if (idle && !wasIdle.current) void reloadChecks();
    wasIdle.current = idle;
  }, [state.step, reloadChecks]);

  useEffect(() => {
    if (isSignedIn && state.step === "signIn" && lastRun.current) void run(lastRun.current);
  }, [isSignedIn, state.step, run]);

  const onChange = (value: string) => {
    setInput(value);
    if (!value.trim() && state.step !== "scanning") setState({ step: "idle" });
  };

  const newScan = () => {
    seq.current += 1;
    lastRun.current = "";
    setState({ step: "idle" });
    setInput("");
    setReceiptFor(null);
    setReceipt("auto");
    focusBox.current = true;
  };

  const folded = searchFolded(state.step);
  useEffect(() => {
    if (folded || !focusBox.current) return;
    focusBox.current = false;
    const timer = setTimeout(() => box.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [folded, state.step]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      if (state.step === "idle" || state.step === "words") await reloadChecks();
      else if (lastRun.current && state.step !== "scanning") await run(lastRun.current);
    } finally {
      setRefreshing(false);
    }
  };

  const fileClaim = (about: string, next: string = ROUTES.check) =>
    router.push(
      (isSignedIn
        ? { pathname: "/claim", params: { about } }
        : { pathname: ROUTES.signIn, params: { next } }) as Href,
    );

  const openCompany = (code: string) => router.push(deliveryCompanyHref(code) as Href);

  const pastePage = async () => {
    const text = await Clipboard.getStringAsync().catch(() => "");
    seq.current += 1;
    setState({ step: "idle" });
    setInput(text ? text.trim() : "");
    if (!text.trim()) toast.show(tApp("clipboardEmpty"));
    focusBox.current = true;
  };

  const companies =
    state.step === "words" ? matchCarriers(input, reference.data?.carriers ?? []) : [];
  const strip = stripOf(stripStep(state), verifiedStore);
  const action = state.step === "phone" ? phoneAction(state.result, verifiedStore) : null;
  const receiptOpen =
    state.step === "store" &&
    isSignedIn &&
    (receipt === "open" ||
      (receipt === "auto" && receiptFor !== null && receiptFor === state.input.trim()));

  const footer =
    state.step === "store" && state.offlineAt !== null ? undefined : state.step === "store" ? (
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button
          testID="verify-file"
          label={t("report.file")}
          size="lg"
          style={{ flex: 1, height: 52 }}
          onPress={() => fileClaim("store")}
        />
        <Button
          testID="add-receipt"
          accessibilityLabel={t("report.addReceipt")}
          icon="picture"
          variant="secondary"
          size="icon"
          style={{ width: 52, height: 52 }}
          onPress={() =>
            isSignedIn
              ? setReceipt("open")
              : router.push({
                  pathname: ROUTES.signIn,
                  params: { next: addReceiptHref(reportLink(state.result, state.input)) },
                } as Href)
          }
        />
      </View>
    ) : action ? (
      <View style={{ gap: 8 }} testID="phone-actions">
        <Text size={12.5} tone="muted" numberOfLines={2}>
          {t(`phone.actions.${action.line}`)}
        </Text>
        <Button
          testID="phone-file"
          label={t(`phone.actions.${action.label}`)}
          block
          size="lg"
          onPress={() => fileClaim(action.about)}
        />
      </View>
    ) : undefined;

  return (
    <Screen
      title={t("title")}
      testID="verify-screen"
      titleEnd={<TitleActions id="check" />}
      onRefresh={() => void refresh()}
      refreshing={refreshing}
      footer={footer}
    >
      {folded ? (
        <ScanBar value={strip?.target || input} title={strip?.title ?? "scan"} onNew={newScan} />
      ) : (
        <>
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
            onPickStore={(url) => {
              setInput(url);
              void run(url);
            }}
            onCompany={openCompany}
            recent={recent}
            busy={state.step === "scanning"}
            inputRef={box}
          />
        </>
      )}
      {state.step === "scanning" ? <ScanSteps kind={state.kind} /> : null}
      {state.step === "words" ? (
        companies.length > 0 ? (
          <View style={{ gap: 6 }} testID="verify-company">
            {companies.map((c) => (
              <View key={c.code} style={{ gap: 2 }}>
                <Text size={14} tone="textSoft">
                  {t("company.line", { name: c.name })}
                </Text>
                <Button
                  label={`${t("company.open")} ›`}
                  variant="ghost"
                  size="sm"
                  onPress={() => openCompany(c.code)}
                  style={{ paddingHorizontal: 0 }}
                />
              </View>
            ))}
          </View>
        ) : (
          <Text size={14} tone="muted" testID="verify-words">
            {t("words")}
          </Text>
        )
      ) : null}
      {state.step === "unresolved" ? (
        <LinkUnresolved
          why={state.why}
          onPastePage={() => void pastePage()}
          onSendShot={() => fileClaim("store", `${ROUTES.newClaim}?about=store`)}
        />
      ) : null}
      {state.step === "error" ? (
        <Text size={14} tone="redText" accessibilityRole="alert" testID="verify-error">
          {state.code === "rate_limited" ? t("errors.rateLimited") : t("errors.generic")}
        </Text>
      ) : null}
      {state.step === "store" && state.offlineAt !== null ? (
        <OfflineBand at={state.offlineAt} />
      ) : null}
      {(state.step === "idle" || state.step === "words") && checksOfflineAt !== null ? (
        <OfflineBand at={checksOfflineAt} actions={false} />
      ) : null}
      {state.step === "store" ? (
        <StoreReport
          key={state.input}
          result={state.result}
          input={state.input}
          follows={followsStore(checks, state.result.store?.profile_id)}
        />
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
      {receiptOpen && state.step === "store" ? (
        <ReceiptSheet
          open
          onClose={() => {
            setReceipt("closed");
            setReceiptFor(null);
          }}
          input={reportLink(state.result, state.input)}
          storeName={storeName(state.result)}
          known={!!state.result.store?.profile_id}
          onFileInstead={() => {
            setReceipt("closed");
            fileClaim("store");
          }}
        />
      ) : null}
    </Screen>
  );
}
