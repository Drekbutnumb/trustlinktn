import type { Detection, ScanMode } from "@/lib/scan";

export type { DetectedKind, DetectedPlatform, Detection, LinkPlatform, ScanMode } from "@/lib/scan";

export interface ScanInput extends Detection {
  mode: ScanMode;
}
