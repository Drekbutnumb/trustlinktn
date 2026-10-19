import type { StoreLookup, Tier } from "@/lib/api";
import type { DetectedKind, DetectedPlatform, ScanMode } from "@/lib/scan";

export type { DetectedKind, DetectedPlatform, ScanMode } from "@/lib/scan";

export interface ScanRequest {
  input?: string;
  value?: string;
  display?: string;
  kind?: DetectedKind;
  platform?: DetectedPlatform | null;
  nonce?: number;
}

export type ScanPhase =
  "idle" | "scanning" | "report" | "empty" | "phone-gate" | "store-gate" | "unknown" | "error";

export type ScanStepId = "platform" | "identity" | "ai" | "ready";

export type LogKey =
  "recognized" | "identity" | "aiReport" | "aiEmpty" | "readyReport" | "readyEmpty" | "failed";

export interface LogLine {
  t: string;
  key: LogKey;
  values?: Record<string, string | number>;
}

export type ScanErrorKind =
  "rate_limited" | "unreachable" | "blocked" | "invalid" | "auth" | "generic";

export interface ScanError {
  kind: ScanErrorKind;
  code: string;
  status: number;
  retryAfterSeconds: number | null;
  starting: boolean;
}

export interface ScanState {
  mode: ScanMode;
  phase: ScanPhase;
  run: number;
  input: string;
  display: string;
  kind: DetectedKind | null;
  platform: DetectedPlatform | null;
  step: number;
  logs: LogLine[];
  result: StoreLookup | null;
  error: ScanError | null;
  startedAt: number;
  scanId: string | null;
  errorAt: number | null;
}

export interface LinkedIdentifier {
  display: string;
  role: "former_name";
}

export interface CodeCount {
  code: string;
  count: number;
}

export interface ReportView {
  kind: "report" | "empty";
  display: string;
  handle: string;
  headline: string;
  typedFormerHandle: string | null;
  initial: string;
  tier: Tier;
  tierCount: number;
  reviewed: number;
  underReview: number;
  underFinalReview: number;
  answered: number;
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
  linked: LinkedIdentifier[];
  linkUnresolved: boolean;
}
