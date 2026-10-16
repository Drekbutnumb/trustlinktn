import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, TextInput, View } from "react-native";

import { Button, Icon, Screen, Text, useToast } from "@/components/ui";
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
import { ROUTES, RECEIPT_PARAM, addReceiptHref, deliveryCompanyHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  MIN_SCAN_MS,
  matchCarriers,
  pastedText,
  phoneAction,
  recentStores,
  searchFolded,
  storeName,
  stripOf,
  targetOf,
  type StripStep,
} from "../data";
import { Idle } from "./Idle";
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
  | { step: "store"; result: StoreLookup; input: string }
  | { step: "phone"; result: PhoneLookup }
  | { step: "unresolved"; input: string }
  | { step: "signIn" }
  | { step: "error"; code: string };

/** What the strip reads of the state (a number's report gives only its display). */
function stripStep(state: VerifyState): StripStep {
  return state.step === "phone"
    ? { step: "phone", display: state.result.display }
    : state.step === "store"
      ? { step: "store", input: state.input }
      : state;
}

/**
 * "Vérifier" (docs/design/verify-desktop.dc.html; website frontend/src/features/verify): a store
 * link or a number in the big box, the scan in place, then the report as cards. A store's report is
 * public (its link may come in `q`, from home's box or a shared link, and may be shared; `receipt=1`
 * opens "Ajouter une preuve d'achat" over it once signed in); a number's report is private, signed
 * in, and never travels in a link: a number that arrives in `q` is taken out of the route at once.
 * While a check runs and once it answers, the search folds into one bar (what was checked,
 * "Nouveau scan") so the report starts near the top; "Nouveau scan" brings the box back, empty and
 * focused. The report's actions sit in the footer, on one row.
 */
export function VerifyScreen() {
  const t = useTranslations("verify");
  const tApp = useTranslations("app.verify");
  const theme = useTheme();
  const toast = useToast();
  const { me, isSignedIn } = useMe();
  const reference = useReference();
  const params = useLocalSearchParams<{ q?: string | string[]; receipt?: string | string[] }>();
  const q = Array.isArray(params.q) ? params.q[0] : params.q;
  const receiptParam = Array.isArray(params.receipt) ? params.receipt[0] : params.receipt;
  const [state, setState] = useState<VerifyState>({ step: "idle" });
  const [input, setInput] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  // `receipt=1`: the proof-of-purchase sheet opens over the report of `q` (once, that store only).
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<"auto" | "open" | "closed">("auto");
  const box = useRef<TextInput>(null);
  // the box takes the focus once it is back on screen ("Nouveau scan", "Coller l'adresse de la page")
  const focusBox = useRef(false);
  const lastRun = useRef("");
  const seq = useRef(0);
  const { checks, reload: reloadChecks, forget } = useMyChecks(isSignedIn);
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

  // `q` (home's box, a shared link, "Ajoutez votre reçu") runs on arrival, then leaves the route:
  // a number never stays in it, and the same link sent again runs again.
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

  /** "Nouveau scan": the box empty and focused, the screen as it was before any check. */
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
  // the whole search is back: the box takes the focus it was promised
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

  /** The claim window, about `about` (through sign-in for a guest). */
  const fileClaim = (about: string, next: string = ROUTES.check) =>
    router.push(
      (isSignedIn
        ? { pathname: "/claim", params: { about } }
        : { pathname: ROUTES.signIn, params: { next } }) as Href,
    );

  /** A delivery company's public page (`/delivery?company=<code>`). */
  const openCompany = (code: string) => router.push(deliveryCompanyHref(code) as Href);

  /** "Coller l'adresse de la page": the clipboard in the box, ready to check. */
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

  // one row (the website's caption over these would take three lines here): the claim, and the
  // proof of purchase as a square icon button named with the website's words
  const footer =
    state.step === "store" ? (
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
                  params: { next: addReceiptHref(state.input) },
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
      // the website's title row: the assistant, then the bell (an account) or the preferences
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
        <View
          testID="verify-unresolved"
          accessibilityRole="alert"
          style={{
            flexDirection: "row",
            gap: 12,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.line,
            borderRadius: theme.radii.md,
            paddingHorizontal: 14,
            paddingVertical: 12,
          }}
        >
          <Icon name="link" size={16} tone="muted" strokeWidth={2.2} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text weight={700} size={15}>
              {t("unresolvedTitle")}
            </Text>
            <Text size={13.5} tone="muted" lineHeight={20}>
              {t("unresolved")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
              <Button
                testID="verify-paste-page"
                label={t("pastePage")}
                icon="clipboard"
                variant="outline"
                size="md"
                onPress={() => void pastePage()}
              />
              <Button
                testID="verify-send-shot"
                label={t("sendShot")}
                icon="picture"
                variant="subtle"
                size="md"
                onPress={() => fileClaim("store", `${ROUTES.newClaim}?about=store`)}
              />
            </View>
          </View>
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
      {receiptOpen && state.step === "store" ? (
        <ReceiptSheet
          open
          onClose={() => {
            setReceipt("closed");
            setReceiptFor(null);
          }}
          input={state.input}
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
