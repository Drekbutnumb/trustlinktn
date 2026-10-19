"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";

import type { StoreLookup } from "@/lib/api";
import { detect } from "@/lib/scan";

import {
  blockedError,
  refineScanError,
  scanStore,
  toScanError,
  type ScanHealthCheck,
  type ScanLookup,
} from "../api";
import { SETTLE_MS, STEP_COUNT, STEP_MS } from "../data";
import type {
  DetectedKind,
  DetectedPlatform,
  LogLine,
  ReportView,
  ScanError,
  ScanMode,
  ScanRequest,
  ScanState,
} from "../types";
import { consoleChrome, formatElapsed, isEmptyResult, mapLookup, newScanId } from "../view";

type Action =
  | {
      type: "start";
      input: string;
      display: string;
      kind: DetectedKind;
      platform: DetectedPlatform | null;
      now: number;
      scanId: string;
    }
  | { type: "tick"; run: number; step: number; now: number }
  | { type: "resolved"; run: number; result: StoreLookup; now: number }
  | { type: "finish"; run: number; now: number }
  | { type: "failed"; run: number; error: ScanError; now: number }
  | { type: "reset" }
  | { type: "mode"; mode: ScanMode };

export function initialScanState(mode: ScanMode): ScanState {
  return {
    mode,
    phase: "idle",
    run: 0,
    input: "",
    display: "",
    kind: null,
    platform: null,
    step: 0,
    logs: [],
    result: null,
    error: null,
    startedAt: 0,
    scanId: null,
    errorAt: null,
  };
}

function lineFor(state: ScanState, n: number, now: number): LogLine | null {
  const t = formatElapsed(now - state.startedAt);
  const result = state.result;
  if (n === 1) return { t, key: "recognized", values: { platform: state.platform ?? "link" } };
  if (!result) return null;
  const view = mapLookup(result);
  if (n === 2) return { t, key: "identity", values: { handles: view.previousHandles.length } };
  if (n === 3) {
    return view.kind === "empty"
      ? { t, key: "aiEmpty", values: { photos: view.photosIndexed } }
      : { t, key: "aiReport", values: { photos: view.photosIndexed, reviewed: view.reviewed } };
  }
  return { t, key: view.kind === "empty" ? "readyEmpty" : "readyReport" };
}

function fillLogs(state: ScanState, upTo: number, now: number): LogLine[] {
  const logs = [...state.logs];
  while (logs.length < upTo) {
    const line = lineFor({ ...state, logs }, logs.length + 1, now);
    if (!line) break;
    logs.push(line);
  }
  return logs;
}

function phaseForStart(mode: ScanMode, kind: DetectedKind): ScanState["phase"] {
  if (kind === "unknown") return "unknown";
  if (kind === "phone") return mode === "store" ? "store-gate" : "phone-gate";
  return mode === "store" ? "unknown" : "scanning";
}

export function scanReducer(state: ScanState, action: Action): ScanState {
  switch (action.type) {
    case "mode":
      return state.mode === action.mode ? state : initialScanState(action.mode);
    case "reset":
      return initialScanState(state.mode);
    case "start": {
      const phase = phaseForStart(state.mode, action.kind);
      return {
        ...initialScanState(state.mode),
        phase,
        run: state.run + 1,
        input: action.input,
        display: action.display,
        kind: action.kind,
        platform: action.platform,
        startedAt: action.now,
        scanId: action.scanId,
      };
    }
    case "tick": {
      if (state.phase !== "scanning" || action.run !== state.run) return state;
      const step = Math.min(action.step, STEP_COUNT - 1);
      return { ...state, step, logs: fillLogs(state, step, action.now) };
    }
    case "resolved": {
      if (state.phase !== "scanning" || action.run !== state.run) return state;
      const next = { ...state, result: action.result };
      return { ...next, logs: fillLogs(next, state.step, action.now) };
    }
    case "finish": {
      if (state.phase !== "scanning" || action.run !== state.run || !state.result) return state;
      if (state.result.link_unresolved) {
        return {
          ...state,
          phase: "error",
          error: blockedError(),
          errorAt: action.now,
          logs: [
            ...fillLogs(state, STEP_COUNT - 1, action.now),
            {
              t: formatElapsed(action.now - state.startedAt),
              key: "failed",
              values: { code: "link_unresolved" },
            },
          ],
        };
      }
      const logs = fillLogs(state, STEP_COUNT - 1, action.now);
      const ready = lineFor({ ...state, logs }, STEP_COUNT, action.now);
      return {
        ...state,
        phase: isEmptyResult(state.result) ? "empty" : "report",
        step: STEP_COUNT,
        logs: ready ? [...logs, ready] : logs,
      };
    }
    case "failed": {
      if (state.phase !== "scanning" || action.run !== state.run) return state;
      const { error } = action;
      const base = {
        ...state,
        errorAt: action.now,
        logs: [
          ...state.logs,
          {
            t: formatElapsed(action.now - state.startedAt),
            key: "failed" as const,
            values: { code: error.code },
          },
        ],
      };
      if (error.kind === "auth") return { ...base, phase: "phone-gate", error: null };
      if (error.kind === "invalid") return { ...base, phase: "unknown", error: null };
      return { ...base, phase: "error", error };
    }
    default:
      return state;
  }
}

export interface ResolvedRequest {
  input: string;
  display: string;
  kind: DetectedKind;
  platform: DetectedPlatform | null;
}

export function resolveRequest(request: ScanRequest, mode: ScanMode): ResolvedRequest | null {
  const input = (request.input ?? request.value ?? "").trim();
  if (!input) return null;
  const display = request.display?.trim();
  if (request.kind !== undefined) {
    return {
      input,
      display: display || input,
      kind: request.kind,
      platform: request.platform ?? null,
    };
  }
  const detected = detect(input, mode);
  if (!detected) return null;
  return {
    input: detected.value,
    display: display || detected.display,
    kind: detected.kind,
    platform: detected.platform,
  };
}

export interface UseScanOptions {
  lookup?: ScanLookup;
  health?: ScanHealthCheck;
  stepMs?: number;
  settleMs?: number;
}

export interface UseScanResult {
  state: ScanState;
  view: ReportView | null;
  chrome: ReturnType<typeof consoleChrome>;
  start: (request: ScanRequest) => void;
  reset: () => void;
  retry: () => void;
}

type Outcome = { ok: true; result: StoreLookup } | { ok: false; error: ScanError };

export function useScan(mode: ScanMode, options: UseScanOptions = {}): UseScanResult {
  const [state, dispatch] = useReducer(scanReducer, mode, initialScanState);

  if (state.mode !== mode) dispatch({ type: "mode", mode });

  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const { phase, run, input } = state;

  useEffect(() => {
    if (phase !== "scanning") return;
    const {
      lookup = scanStore,
      health,
      stepMs = STEP_MS,
      settleMs = SETTLE_MS,
    } = optionsRef.current;
    const controller = new AbortController();
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const live = () => !controller.signal.aborted;
    const later = (ms: number, fn: () => void) => {
      timers.push(setTimeout(fn, ms));
    };

    for (let n = 1; n < STEP_COUNT; n++) {
      later(stepMs * n, () => {
        if (live()) dispatch({ type: "tick", run, step: n, now: Date.now() });
      });
    }
    const firstStep = new Promise<void>((resolve) => later(stepMs, resolve));
    const theatre = new Promise<void>((resolve) => later(stepMs * STEP_COUNT + settleMs, resolve));

    let request: Promise<Outcome>;
    try {
      request = lookup(input, { signal: controller.signal }).then(
        (result): Outcome => ({ ok: true, result }),
        (error: unknown): Outcome => ({ ok: false, error: toScanError(error) }),
      );
    } catch (error) {
      request = Promise.resolve({ ok: false, error: toScanError(error) });
    }

    void request.then((outcome) => {
      if (!live()) return;
      if (outcome.ok) {
        dispatch({ type: "resolved", run, result: outcome.result, now: Date.now() });
        void theatre.then(() => {
          if (live()) dispatch({ type: "finish", run, now: Date.now() });
        });
      } else {
        const refined = refineScanError(outcome.error, { health, signal: controller.signal });
        void Promise.all([refined, firstStep]).then(([error]) => {
          if (live()) dispatch({ type: "failed", run, error, now: Date.now() });
        });
      }
    });

    return () => {
      controller.abort();
      for (const timer of timers) clearTimeout(timer);
    };
  }, [phase, run, input]);

  const start = useCallback(
    (request: ScanRequest) => {
      const resolved = resolveRequest(request, mode);
      if (!resolved) return;
      dispatch({
        type: "start",
        input: resolved.input,
        display: resolved.display,
        kind: resolved.kind,
        platform: resolved.platform,
        now: Date.now(),
        scanId: newScanId(),
      });
    },
    [mode],
  );

  const reset = useCallback(() => dispatch({ type: "reset" }), []);

  const retry = useCallback(() => {
    if (!state.input) return;
    start({
      input: state.input,
      display: state.display,
      kind: state.kind ?? undefined,
      platform: state.platform,
      nonce: Date.now(),
    });
  }, [start, state.input, state.display, state.kind, state.platform]);

  const view = useMemo(() => (state.result ? mapLookup(state.result) : null), [state.result]);
  const chrome = useMemo(() => consoleChrome(state), [state]);

  return { state, view, chrome, start, reset, retry };
}
