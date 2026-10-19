"use client";

import { useTranslations } from "next-intl";

import { tintOf } from "@/components/brand";
import type { CSSVarStyle } from "@/lib/css-vars";
import { cn } from "@/lib/utils";

type Party = { profile_id?: string | null; slug?: string | null; name: string | null };

export function partySeed(other: Party, fallback: string): string {
  return other.profile_id ?? other.slug ?? other.name ?? fallback;
}

export function partyTint(other: Party, fallback = ""): CSSVarStyle {
  const tint = tintOf(partySeed(other, fallback));
  return { "--tl-a": `var(--tint-${tint})`, "--tl-b": `var(--tint-${tint}-deep)` };
}

export function VerifiedTag({
  kind,
  className,
}: {
  kind: "social" | "native";
  className?: string;
}) {
  const t = useTranslations("messages");
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full ps-2 pe-2.5 font-bold whitespace-nowrap text-text",
        kind === "native"
          ? "border-[1.5px] border-dashed border-line-hi bg-transparent"
          : "border border-line-hi bg-panel2",
        className,
      )}
    >
      {t(`tag.${kind === "native" ? "native" : "social"}`)}
    </span>
  );
}
