"use client";

import { useTranslations } from "next-intl";

import type { DetectedPlatform } from "@/lib/scan";

/**
 * The label of a platform code ("TikTok", "lien de partage TikTok", "numéro
 * tunisien"...). One catalog entry per code, `scanner.detected.kinds.<code>`,
 * shared with the hero's "Détecté :" chip: a new platform is one rule in
 * `@/lib/scan` plus one key there.
 */
export function usePlatformLabel(): (platform: DetectedPlatform) => string {
  const t = useTranslations("scanner.detected.kinds");
  return (platform) => t(platform);
}
