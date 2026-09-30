/**
 * Hero feature — shared types.
 *
 * The paste box never judges anyone: it only recognises *what* was pasted
 * (a store link, a Tunisian number, or nothing it knows) so the console can
 * call the right endpoint. The detection itself, its types and the platform
 * codes live in `@/lib/scan` (shared with the console); the labels under
 * `scanner.detected.kinds.*`.
 */
import type { Detection, ScanMode } from "@/lib/scan";

export type { DetectedKind, DetectedPlatform, Detection, LinkPlatform, ScanMode } from "@/lib/scan";

/** What `onScan` receives: the detection plus the mode it was made in. */
export interface ScanInput extends Detection {
  mode: ScanMode;
}
