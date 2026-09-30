/**
 * Types shared by the scan console (the "Console de scan" / "Rapport acheteur"
 * aside of the landing page, docs/design/landing-desktop.dc.html).
 *
 * The hero (paste box + mode switch) hands the console a `ScanRequest`; the
 * console runs the state machine (`useScan`) and renders one of the states of
 * the drawing: idle, scanning, report, empty, phone gate, store gate, unknown
 * input, and the error states.
 */
import type { StoreLookup, Tier } from "@/lib/api";
import type { DetectedKind, DetectedPlatform, ScanMode } from "@/lib/scan";

/**
 * The mode ("Je suis acheteur" / "Je suis une boutique"), what the paste box
 * holds and the platform codes are the shared detection's (`@/lib/scan`), so
 * the hero's result is passed through untouched. Platform labels live under
 * `scanner.detected.kinds.<code>` (one catalog for the hero chip and the console).
 */
export type { DetectedKind, DetectedPlatform, ScanMode } from "@/lib/scan";

/**
 * What the hero passes to `<ScanConsole request={...} />` (its `onScan`
 * `ScanInput` fits as is), or what an "Essayer :" example chip produces inside
 * the console. One of `input` / `value` is required.
 */
export interface ScanRequest {
  /** What the API receives (E.164 for a number, the trimmed text for a link). */
  input?: string;
  /** Alias of `input`: the hero's `ScanInput.value`. */
  value?: string;
  /** What the visitor sees in the console (`+216 XX XXX XXX`); defaults to `input`. */
  display?: string;
  /**
   * The hero's detection, when it has one (used as is). Missing (example chips,
   * permalinks): the console runs the shared `detect()` on `input`.
   */
  kind?: DetectedKind;
  platform?: DetectedPlatform | null;
  /** Changes on every submit so the same text can be scanned twice in a row. */
  nonce?: number;
}

export type ScanPhase =
  "idle" | "scanning" | "report" | "empty" | "phone-gate" | "store-gate" | "unknown" | "error";

/** The scan steps of the drawing (`stepLabels`), in order. */
export type ScanStepId = "platform" | "identity" | "ai" | "ready";

export type LogKey =
  "recognized" | "identity" | "aiReport" | "aiEmpty" | "readyReport" | "readyEmpty" | "failed";

/** One mono line of the scanning log: a timestamp and a message descriptor. */
export interface LogLine {
  /** `mm:ss.d` elapsed since the scan started. */
  t: string;
  key: LogKey;
  values?: Record<string, string | number>;
}

export type ScanErrorKind =
  "rate_limited" | "unreachable" | "blocked" | "invalid" | "auth" | "generic";

export interface ScanError {
  kind: ScanErrorKind;
  /** Backend code (`rate_limited`, `network_error`, `link_unresolved`...). */
  code: string;
  status: number;
  retryAfterSeconds: number | null;
  /**
   * The services are starting, not down: `GET /health` answered 503 after the failed
   * scan (`refineScanError`), or the call itself was a 503 `service_unavailable`.
   */
  starting: boolean;
}

export interface ScanState {
  mode: ScanMode;
  phase: ScanPhase;
  /** Increments on every scan; timers and requests of an older run are ignored. */
  run: number;
  /** What was sent to the API (E.164 for a number). */
  input: string;
  /** What the console shows for it (the typed text, a formatted number). */
  display: string;
  kind: DetectedKind | null;
  platform: DetectedPlatform | null;
  /** 0..3 while scanning (index of the active step), 4 when done. */
  step: number;
  logs: LogLine[];
  /** Raw API answer once received (may arrive before the theatre ends). */
  result: StoreLookup | null;
  error: ScanError | null;
  /** `Date.now()` when the scan started. */
  startedAt: number;
  /** Local short id shown as `scan #xxxxx` (the API has no scan id). */
  scanId: string | null;
  /** `Date.now()` when the scan failed (rate-limit countdown starts here). */
  errorAt: number | null;
}

/**
 * A linked identifier under the store in the identity tree. Former names only: linked
 * numbers are moderator-only (hard rules, api map 8.10) and never reach a public page.
 */
export interface LinkedIdentifier {
  /** As shown: a former handle of the page. */
  display: string;
  role: "former_name";
}

/** A count of something keyed by a backend code (claim type, status, outcome). */
export interface CodeCount {
  code: string;
  count: number;
}

/**
 * The store lookup, mapped for the report. Facts only (api map 2.7): the tier
 * describes the evidence state, never the person; no score, no evidence.
 */
export interface ReportView {
  /** `empty` = nothing on record and no other fact (drawing: "Nouvelle sur notre radar"). */
  kind: "report" | "empty";
  /** `LookupOut.display` (masked for numbers, the handle for stores). */
  display: string;
  /** Current handle from the store facts, else the display without the platform host. */
  handle: string;
  /**
   * The identifier line of the report: `display`, with a former handle the
   * visitor typed swapped for the current one (`resolveHeadline` in view.ts).
   */
  headline: string;
  /** The former handle the visitor typed (`display` ends with it), else `null`. */
  typedFormerHandle: string | null;
  /** Avatar letter. */
  initial: string;
  tier: Tier;
  /** Number that goes with the tier text (`{count}` in `console.tiers.<tier>.text`). */
  tierCount: number;
  reviewed: number;
  underReview: number;
  underFinalReview: number;
  /** Reviewed claims the store replied to in the thread (`StoreFactsOut.answered`). */
  answered: number;
  /**
   * Reviewed claims resolved by agreement (`StoreFactsOut.settled`). A claim can be both
   * answered and settled, or settled without a thread reply: the two counts are shown side by
   * side, never added.
   */
  settled: number;
  byType: CodeCount[];
  pendingByType: CodeCount[];
  byStatus: CodeCount[];
  byOutcome: CodeCount[];
  ownerVerified: boolean;
  verifiedSince: string | null;
  firstSeen: string | null;
  previousHandles: string[];
  nameChanges: number;
  photosIndexed: number;
  photosAlsoOnOtherStores: number;
  originalsRegistered: number;
  ordersConfirmed: number;
  distinctBuyers: number;
  ratingsCount: number;
  /** Rows of the identity tree: the former names of the page. */
  linked: LinkedIdentifier[];
  linkUnresolved: boolean;
}
