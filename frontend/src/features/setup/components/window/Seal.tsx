"use client";

import { useTranslations } from "next-intl";

import { Seal as BrandSeal } from "@/components/brand";

/** The green seal "VÉRIFIÉE · TRUSTLINKTN" of the set-up (drawing `ob-seal`): the shared brand seal
 * with the set-up's words. */
export function Seal({ size, className }: { size: number; className?: string }) {
  const t = useTranslations("setup.window.done");
  return <BrandSeal size={size} text={t("seal")} className={className} />;
}
