"use client";

/**
 * The "Console de scan" / "Rapport acheteur" of the landing page: the star of
 * the drawing (docs/design/landing-desktop.dc.html, the <aside>).
 *
 * The hero owns the paste box and the mode switch; it passes `mode` and, on
 * submit, a `request` (`{ input, kind?, platform?, nonce }`). The console runs
 * the state machine (`useScan`) and draws the state: viewfinder corners,
 * 4-segment progress, LEDs + live clock, radar while idle, scan beam + mono
 * log while scanning, then the report / empty result / gates / errors.
 *
 * 520 px wide on desktop (`xl:`, where the header is the desktop one), full width
 * stacked under the box on phones and tablets.
 *
 * Assistive technology: one polite status region (outside the busy scanning block)
 * announces the start of a scan, the settled steps and the result. The aside itself
 * takes keyboard focus (`tabIndex={-1}`) when the control that was pressed is about to
 * unmount (an "Essayer :" chip, "Réessayer"), and "Nouveau scan" leaves the focus to
 * the page (`onReset`, which moves it to the paste box) or keeps it here.
 */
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
  /** "Je suis acheteur" / "Je suis une boutique". A change empties the console. */
  mode: ScanMode;
  /** The hero's `onScan` object. A new object (or `nonce`) starts a scan. */
  request?: ScanRequest | null;
  /**
   * "Nouveau scan" was pressed: the hero should clear its paste box and may focus it
   * (the button is about to unmount; when focus is still in the console afterwards, the
   * console takes it).
   */
  onReset?: () => void;
  /** An "Essayer :" chip started a scan: the hero may mirror the text in its box. */
  onExample?: (request: ScanRequest) => void;
  /**
   * The state machine moved (new phase or result): the page uses it to drive the hero
   * (`idle` / `loading`) and the level map ("résultat du scan" on the tier of the last scan).
   * `view` is the mapped lookup while the phase is `report` / `empty`, `null` otherwise.
   */
  onStateChange?: (state: ScanState, view: ReportView | null) => void;
  /** Test seam: replaces `POST /lookup/store`. */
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
  // Phone drawing (landing-mobile.dc.html): a finished scan is the compact "Dernier scan"
  // card under the paste box, not the console frame. Every other state keeps the frame.
  const compact = phone && state.phase === "report" && view !== null;

  // Each request object from the hero starts one scan (the hero bumps `nonce` to re-scan).
  const handled = useRef<ScanRequest | null>(null);
  const start = scan.start;
  useEffect(() => {
    if (!request || handled.current === request) return;
    handled.current = request;
    start(request);
  }, [request, start]);

  // Tell the page where the machine is. The latest callback is kept in a ref so an inline
  // handler never restarts the effect; it fires on every step of the machine (the page's
  // setState calls bail out when nothing changed).
  const notify = useRef(onStateChange);
  useEffect(() => {
    notify.current = onStateChange;
  }, [onStateChange]);
  const settledView = state.phase === "report" || state.phase === "empty" ? view : null;
  useEffect(() => {
    notify.current?.(state, settledView);
  }, [state, settledView]);

  // The control that was pressed unmounts with the next state: focus moves here first
  // (synchronously, while it still exists), so it never drops to <body>.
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
      // Programmatic focus target only (never in the tab order): the console's own chrome
      // shows the state, so the generic red ring of `[tabindex]:focus-visible` stays off.
      tabIndex={-1}
      data-slot="scan-console"
      data-phase={state.phase}
      data-mode={mode}
      data-layout={compact ? "compact" : "console"}
      className={cn(
        "w-full focus-visible:outline-none",
        // Drawing (phone): the "Dernier scan" section starts 8 px under the hero's helper line.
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
