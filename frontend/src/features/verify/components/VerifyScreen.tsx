"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Icon, Kbd } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import {
  ApiError,
  lookupPhone,
  lookupStore,
  useMe,
  useReference,
  type PhoneLookup,
  type StoreLookup,
} from "@/lib/api";
import { signInHref } from "@/lib/auth/guard";
import { deliveryCompanyHref, RECEIPT_PARAM, ROUTES } from "@/lib/routes";
import { detect } from "@/lib/scan";
import { cn } from "@/lib/utils";

import { matchCarriers } from "../suggest";
import styles from "../verify.module.css";
import { Idle } from "./Idle";
import { PhoneReport } from "./PhoneReport";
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

/** The scan shows its steps at least this long, so the reader sees what is gathered. */
const MIN_SCAN_MS = 900;

/** A key typed outside a field, a window or a menu (the page's own shortcuts: "/" and "N"). */
function pageKey(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return false;
  const el = event.target instanceof HTMLElement ? event.target : null;
  if (!el) return true;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return false;
  return !el.closest('[role="dialog"],[role="menu"],[role="listbox"]');
}

/**
 * "Vérifier" (docs/design/verify-desktop.dc.html, build map 2.2): a store link or a number, the scan in
 * place, then the report as the page itself. A store's report is public (its link may travel in
 * `?q=`, and `&receipt=1` opens "Ajouter une preuve d'achat" over it); a number's report is private,
 * signed in, and never travels in a URL. "/" focuses the box, "N" starts a new scan.
 */
export function VerifyScreen() {
  const t = useTranslations("verify");
  const params = useSearchParams();
  const { me, isSignedIn } = useMe();
  const reference = useReference();
  const [state, setState] = useState<VerifyState>({ step: "idle" });
  const [input, setInput] = useState(params.get("q") ?? "");
  // `&receipt=1`: the proof-of-purchase window opens over the report of `?q=` (once, that store only).
  const [receiptFor, setReceiptFor] = useState(() =>
    params.get(RECEIPT_PARAM) === "1" ? (params.get("q") ?? "").trim() : null,
  );
  const box = useRef<HTMLInputElement>(null);
  const started = useRef(false);
  const runId = useRef(0);

  const run = useCallback(async (raw: string) => {
    const id = ++runId.current;
    const found = raw.trim() ? detect(raw, "buyer") : null;
    if (!found || found.kind === "unknown") {
      setState({ step: raw.trim() ? "words" : "idle" });
      return;
    }
    const kind = found.kind === "phone" ? "phone" : "store";
    setState({ step: "scanning", kind, target: kind === "store" ? found.value : "" });
    const wait = new Promise((r) => window.setTimeout(r, MIN_SCAN_MS));
    // A new scan started meanwhile: this one's answer is dropped.
    const current = () => id === runId.current;
    try {
      if (kind === "phone") {
        const result = await lookupPhone(found.value);
        await wait;
        if (current()) setState({ step: "phone", result });
      } else {
        const result = await lookupStore(found.value);
        await wait;
        if (!current()) return;
        setState(
          result.link_unresolved
            ? { step: "unresolved", input: found.value }
            : { step: "store", result, input: found.value },
        );
      }
    } catch (error) {
      await wait;
      if (!current()) return;
      if (error instanceof ApiError && error.status === 401) setState({ step: "signIn" });
      else
        setState({ step: "error", code: error instanceof ApiError ? error.code : "network_error" });
    }
  }, []);

  /** "Nouveau scan": the box empty and focused, the page as it was before any check. */
  const newScan = useCallback(() => {
    runId.current += 1;
    setState({ step: "idle" });
    setInput("");
    setReceiptFor(null);
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    window.setTimeout(() => box.current?.focus(), 0);
  }, []);

  // A store link in `?q=` (a shared or bookmarked report) runs once on arrival.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const q = params.get("q");
    if (q) window.setTimeout(() => void run(q), 0);
  }, [params, run]);

  const scanned = state.step !== "idle" && state.step !== "words";

  // The page's keys, as drawn: "/" focuses the box, "N" starts a new scan once something is shown.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!pageKey(event)) return;
      if (event.key === "/") {
        event.preventDefault();
        box.current?.focus();
      } else if ((event.key === "n" || event.key === "N") && scanned) {
        event.preventDefault();
        newScan();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [scanned, newScan]);

  const companies = useMemo(
    () => (state.step === "words" ? matchCarriers(input, reference.data?.carriers ?? []) : []),
    [state.step, input, reference.data],
  );

  const stripTitle =
    state.step === "phone" ||
    state.step === "signIn" ||
    (state.step === "scanning" && state.kind === "phone")
      ? me?.verified_store
        ? t("strip.buyer")
        : t("strip.private")
      : t("strip.scan");
  const stripTarget =
    state.step === "store" || state.step === "unresolved"
      ? state.input
      : state.step === "scanning"
        ? state.target
        : state.step === "phone"
          ? state.result.display
          : "";

  return (
    <AppPage
      title={t("title")}
      titleExtra={<span className="text-[14px] text-muted max-[900px]:hidden">{t("lead")}</span>}
      narrow
    >
      <SearchBox
        value={input}
        onChange={setInput}
        onRun={() => void run(input)}
        busy={state.step === "scanning"}
        onSample={(value) => {
          setInput(value);
          void run(value);
        }}
        onPickStore={(url) => {
          setInput(url);
          void run(url);
        }}
        inputRef={box}
      />
      {scanned ? (
        <div className={styles.strip} data-testid="scan-strip">
          <span className={styles.k}>{stripTitle}</span>
          <span className="min-w-0 flex-1 truncate font-mono text-[14px] font-semibold">
            {stripTarget}
          </span>
          <button type="button" className={styles.stripBtn} onClick={newScan}>
            {t("strip.new")}
            <Kbd>N</Kbd>
          </button>
        </div>
      ) : null}
      {state.step === "scanning" ? <ScanSteps kind={state.kind} /> : null}
      {state.step === "words" ? (
        companies.length > 0 ? (
          <div className="mt-3 flex flex-col gap-1.5" data-testid="verify-company">
            {companies.map((c) => (
              <p key={c.code} className="m-0 text-[14px] text-text-soft">
                {t("company.line", { name: c.name })}{" "}
                <Link href={deliveryCompanyHref(c.code)} className={styles.quietLink}>
                  {t("company.open")} ›
                </Link>
              </p>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-[14px] text-muted">{t("words")}</p>
        )
      ) : null}
      {state.step === "unresolved" ? (
        <div
          className={cn(styles.block, "flex items-start gap-3")}
          role="status"
          data-testid="verify-unresolved"
        >
          <span aria-hidden="true" className={styles.unresolvedIcon}>
            <Icon name="link" size={16} strokeWidth={2.2} />
          </span>
          <div className="min-w-0 flex-1">
            <strong className="text-[15px]">{t("unresolvedTitle")}</strong>
            <p className="mt-1 mb-0 text-[13.5px] leading-[1.55] text-muted">{t("unresolved")}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                className={cn(styles.ghost, styles.ghostHi)}
                onClick={async () => {
                  const text = await navigator.clipboard?.readText().catch(() => "");
                  runId.current += 1;
                  setState({ step: "idle" });
                  setInput(text ? text.trim() : "");
                  window.setTimeout(() => box.current?.focus(), 0);
                }}
              >
                <Icon name="clipboard" size={14} strokeWidth={2.2} />
                {t("pastePage")}
              </button>
              <Link
                href={
                  isSignedIn
                    ? `${ROUTES.newClaim}?about=store`
                    : signInHref(`${ROUTES.newClaim}?about=store`)
                }
                className={cn(styles.ghost, styles.ghostMuted, "no-underline")}
              >
                <Icon name="picture" size={14} strokeWidth={2.2} />
                {t("sendShot")}
              </Link>
            </div>
          </div>
        </div>
      ) : null}
      {state.step === "error" ? (
        <p role="alert" className="mt-3 text-[14px] text-red-text">
          {state.code === "rate_limited" ? t("errors.rateLimited") : t("errors.generic")}
        </p>
      ) : null}
      {state.step === "store" ? (
        <StoreReport
          key={state.input}
          result={state.result}
          input={state.input}
          receiptOnOpen={receiptFor !== null && receiptFor === state.input.trim()}
        />
      ) : null}
      {state.step === "phone" ? <PhoneReport result={state.result} /> : null}
      {state.step === "signIn" ? <PhoneReport result={null} /> : null}
      {state.step === "idle" || state.step === "words" ? (
        <Idle
          onOpen={(link) => {
            setInput(link);
            void run(link);
          }}
        />
      ) : null}
    </AppPage>
  );
}
