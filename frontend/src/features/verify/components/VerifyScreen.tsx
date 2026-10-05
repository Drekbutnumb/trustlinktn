"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { AppPage } from "@/features/shell";
import { ApiError, lookupPhone, lookupStore, type PhoneLookup, type StoreLookup } from "@/lib/api";
import { detect } from "@/lib/scan";

import { Idle } from "./Idle";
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

/** The scan shows its steps at least this long, so the reader sees what is gathered. */
const MIN_SCAN_MS = 900;

/**
 * "Vérifier" (docs/design/verify-desktop.dc.html, build map 2.2): a store link or a number, the scan in
 * place, then the report as the page itself. A store's report is public (its link may travel in
 * `?q=`); a number's report is private, signed in, and never travels in a URL.
 */
export function VerifyScreen() {
  const t = useTranslations("verify");
  const params = useSearchParams();
  const [state, setState] = useState<VerifyState>({ step: "idle" });
  const [input, setInput] = useState(params.get("q") ?? "");
  const started = useRef(false);

  const run = useCallback(async (raw: string) => {
    const found = raw.trim() ? detect(raw, "buyer") : null;
    if (!found || found.kind === "unknown") {
      setState({ step: raw.trim() ? "words" : "idle" });
      return;
    }
    const kind = found.kind === "phone" ? "phone" : "store";
    setState({ step: "scanning", kind });
    const wait = new Promise((r) => window.setTimeout(r, MIN_SCAN_MS));
    try {
      if (kind === "phone") {
        const result = await lookupPhone(found.value);
        await wait;
        setState({ step: "phone", result });
      } else {
        const result = await lookupStore(found.value);
        await wait;
        setState(
          result.link_unresolved
            ? { step: "unresolved", input: found.value }
            : { step: "store", result, input: found.value },
        );
      }
    } catch (error) {
      await wait;
      if (error instanceof ApiError && error.status === 401) setState({ step: "signIn" });
      else
        setState({ step: "error", code: error instanceof ApiError ? error.code : "network_error" });
    }
  }, []);

  // A store link in `?q=` (a shared or bookmarked report) runs once on arrival.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const q = params.get("q");
    if (q) window.setTimeout(() => void run(q), 0);
  }, [params, run]);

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
      />
      {state.step === "scanning" ? <ScanSteps kind={state.kind} /> : null}
      {state.step === "words" ? <p className="mt-3 text-[14px] text-muted">{t("words")}</p> : null}
      {state.step === "unresolved" ? (
        <p className="mt-3 rounded-md border border-dashed border-line px-4 py-3 text-[14px] text-muted">
          {t("unresolved")}
        </p>
      ) : null}
      {state.step === "error" ? (
        <p role="alert" className="mt-3 text-[14px] text-red-text">
          {state.code === "rate_limited" ? t("errors.rateLimited") : t("errors.generic")}
        </p>
      ) : null}
      {state.step === "store" ? <StoreReport result={state.result} input={state.input} /> : null}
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
