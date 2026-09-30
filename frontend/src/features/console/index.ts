/**
 * Public surface of the scan console feature: what the landing page imports, and nothing
 * else ("@/features/console"). The state machine, the lists and the mapping are internal.
 *
 * The input detection and its types (detect(), ScanMode, DetectedPlatform...)
 * are shared with the hero and come from "@/lib/scan", not from here.
 */
export { ScanConsole, type ScanConsoleProps } from "./components/ScanConsole";
export type { ReportView, ScanRequest, ScanState } from "./types";
