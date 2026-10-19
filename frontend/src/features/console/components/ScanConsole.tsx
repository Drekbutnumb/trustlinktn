"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, type ComponentProps } from "react";

import {
  CornerBrackets,
  ProgressSegments,
  ScanBeam,
  ScanlineOverlay,
  type CSSVarStyle,
} from "@/components/brand";
import { VisuallyHidden } from "@/components/ui";
import { useReference } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, composeRefs } from "@/lib/utils";

import type { ScanLookup } from "../api";
import styles from "../console.module.css";
import type { ExampleDef } from "../data";
import { useClock } from "../hooks/useClock";
import { usePhoneLayout } from "../hooks/usePhoneLayout";
import { useScan } from "../hooks/useScan";
import { useSettledStep } from "../hooks/useSettledStep";
import type { ReportView, ScanMode, ScanRequest, ScanState } from "../types";
import { announcedStep } from "../view";
import { ConsoleEmpty } from "./ConsoleEmpty";
import { ConsoleError } from "./ConsoleError";
import { PhoneGate, StoreGate } from "./ConsoleGates";
import { ConsoleHeader } from "./ConsoleHeader";
import { ConsoleIdle } from "./ConsoleIdle";
import { ConsoleReport } from "./ConsoleReport";
import { ConsoleReportCompact } from "./ConsoleReportCompact";
import { ConsoleScanning } from "./ConsoleScanning";
import { ConsoleUnknown } from "./ConsoleUnknown";

export interface ScanConsoleProps extends Omit<ComponentProps<"aside">, "children"> {
  mode: ScanMode;
  request?: ScanRequest | null;
  onReset?: () => void;
  onExample?: (request: ScanRequest) => void;
  onStateChange?: (state: ScanState, view: ReportView | null) => void;
  lookup?: ScanLookup;
}

export function ScanConsole({
  mode,
  request = null,
  onReset,
  onExample,
  onStateChange,
  lookup,
  className,
  style,
  ref,
  ...rest
}: ScanConsoleProps) {
  const t = useTranslations("console");
  const scan = useScan(mode, { lookup });
  const reference = useReference();
  const clock = useClock();
  const phone = usePhoneLayout();
  const { state, view, chrome } = scan;
  const settledStep = useSettledStep(state);
  const asideRef = useRef<HTMLElement>(null);
  const compact = phone && state.phase === "report" && view !== null;

  const handled = useRef<ScanRequest | null>(null);
  const start = scan.start;
  useEffect(() => {
    if (!request || handled.current === request) return;
    handled.current = request;
    start(request);
  }, [request, start]);

  const notify = useRef(onStateChange);
  useEffect(() => {
    notify.current = onStateChange;
  }, [onStateChange]);
  const settledView = state.phase === "report" || state.phase === "empty" ? view : null;
  useEffect(() => {
    notify.current?.(state, settledView);
  }, [state, settledView]);

  const focusConsole = () => asideRef.current?.focus();

  const handleReset = () => {
    scan.reset();
    onReset?.();
    const active = document.activeElement;
    const aside = asideRef.current;
    if (aside && (!active || active === document.body || aside.contains(active))) aside.focus();
  };

  const handleExample = (example: ExampleDef) => {
    const req: ScanRequest = { input: example.input, nonce: Date.now() };
    focusConsole();
    onExample?.(req);
    scan.start(req);
  };

  const handleRetry = () => {
    focusConsole();
    scan.retry();
  };

  const { isSignedIn } = useAuth();
  const title = t(`title.${mode}`);
  const levelLabel = view ? t(`tiers.${view.tier}.label`) : "";
  const stepId = settledStep === null ? null : announcedStep(settledStep);
  let announcement = "";
  switch (state.phase) {
    case "scanning":
      announcement = stepId
        ? t("status.announce.step", { step: t(`steps.${stepId}`) })
        : t("status.announce.scanning", { input: state.input });
      break;
    case "report":
      announcement = t("status.announce.report", { level: levelLabel });
      break;
    case "empty":
      announcement = t("status.announce.empty");
      break;
    case "phone-gate":
    case "store-gate":
      announcement = isSignedIn ? t("status.announce.gateSignedIn") : t("status.announce.gate");
      break;
    case "unknown":
      announcement = t("status.announce.unknown");
      break;
    case "error":
      announcement = t("status.announce.error");
      break;
  }

  let body = null;
  switch (state.phase) {
    case "idle":
      body = <ConsoleIdle mode={mode} onExample={handleExample} />;
      break;
    case "scanning":
      body = <ConsoleScanning input={state.display} step={state.step} logs={state.logs} />;
      break;
    case "report":
      if (view && compact) {
        body = <ConsoleReportCompact view={view} input={state.input} platform={state.platform} />;
      } else if (view) {
        body = (
          <ConsoleReport
            view={view}
            input={state.input}
            platform={state.platform}
            scanId={state.scanId}
            clock={clock}
            reference={reference.data}
          />
        );
      }
      break;
    case "empty":
      body = view ? (
        <ConsoleEmpty view={view} input={state.input} platform={state.platform} />
      ) : null;
      break;
    case "phone-gate":
      body = <PhoneGate input={state.display} />;
      break;
    case "store-gate":
      body = <StoreGate input={state.display} />;
      break;
    case "unknown":
      body = <ConsoleUnknown mode={mode} />;
      break;
    case "error":
      body = state.error ? (
        <ConsoleError
          input={state.display}
          error={state.error}
          errorAt={state.errorAt}
          onRetry={handleRetry}
        />
      ) : null;
      break;
  }

  const vars: CSSVarStyle = { "--tl-glow": chrome.glow, ...style };

  return (
    <aside
      ref={composeRefs(asideRef, ref)}
      aria-label={title}
      tabIndex={-1}
      data-slot="scan-console"
      data-phase={state.phase}
      data-mode={mode}
      data-layout={compact ? "compact" : "console"}
      className={cn(
        "w-full focus-visible:outline-none",
        compact ? "flex flex-col pt-2" : cn(styles.aside, "xl:w-[520px] xl:shrink-0 xl:self-start"),
        className,
      )}
      style={vars}
      {...rest}
    >
      {compact ? null : (
        <>
          <span className="tl-gb" aria-hidden="true" />
          <CornerBrackets state={chrome.brackets} />
          <ProgressSegments active={chrome.segmentsActive} complete={chrome.segmentsComplete} />
          {chrome.scanning ? (
            <>
              <ScanlineOverlay />
              <ScanBeam />
            </>
          ) : null}
          <ConsoleHeader
            mode={mode}
            chrome={chrome}
            scanId={state.scanId}
            clock={clock}
            onReset={handleReset}
          />
        </>
      )}
      <VisuallyHidden role="status" aria-live="polite">
        {announcement}
      </VisuallyHidden>
      {body}
    </aside>
  );
}
