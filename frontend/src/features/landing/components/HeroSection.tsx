import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { ScrollHint } from "@/features/chrome";
import { ANCHORS } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { Crescent } from "./Crescent";

export type HeroSectionProps = ComponentProps<"section">;

export function HeroSection({ className, children, ...rest }: HeroSectionProps) {
  const t = useTranslations("hero");

  return (
    <section
      data-slot="landing-hero"
      className={cn(
        "relative flex flex-col gap-4 overflow-hidden px-4 pt-8 pb-4 md:px-8 lg:px-16",
        "xl:min-h-[720px] xl:flex-row xl:gap-14 xl:px-16 xl:pt-[60px] xl:pb-[110px]",
        className,
      )}
      {...rest}
    >
      <Crescent />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-16 bottom-0 hidden h-[110px] bg-[linear-gradient(180deg,transparent,var(--bg))] xl:block"
      />
      {children}
      <ScrollHint targetId={ANCHORS.verify} label={t("scrollHint")} className="max-xl:hidden" />
    </section>
  );
}
