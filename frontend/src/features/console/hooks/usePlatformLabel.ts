"use client";

import { useTranslations } from "next-intl";

import type { DetectedPlatform } from "@/lib/scan";

export function usePlatformLabel(): (platform: DetectedPlatform) => string {
  const t = useTranslations("scanner.detected.kinds");
  return (platform) => t(platform);
}
