"use client";

import { useTranslations } from "next-intl";

import { Seal as BrandSeal } from "@/components/brand";

export function Seal({ size, className }: { size: number; className?: string }) {
  const t = useTranslations("setup.window.done");
  return <BrandSeal size={size} text={t("seal")} className={className} />;
}
