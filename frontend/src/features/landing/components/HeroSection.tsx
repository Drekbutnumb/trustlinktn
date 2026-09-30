import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { ScrollHint } from "@/features/chrome";
import { ANCHORS } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { Crescent } from "./Crescent";

/** `children`: the hero column and the scan console, in that order (`ScanStage`). */
export type HeroSectionProps = ComponentProps<"section">;

/**
 * The hero of the landing page (drawing: `<section>` of 720 px, padding 60 px 64 px 0,
 * 56 px between the left column and the console, the crescent watermark, the fade to the
 * page colour at the bottom and the "Comment on vérifie" hint).
 *
 * Desktop (`xl`, where the header is the desktop one): the hero column and the 520 px
 * console side by side. Under it (phone drawing): 32 px 16 px 16 px padding, 16 px gaps,
 * the console stacked full width under the paste box, no fade and no hint. On phones
 * (below `md`) the console itself turns a finished scan into the drawing's compact
 * "Dernier scan" card (`ScanConsole`, `data-layout="compact"`); the other states keep the
 * console frame, idle without the desktop's 500 px minimum.
 *
 * Instead of the drawing's fixed 720 px with `overflow: hidden`, the section has that
 * height as a minimum and keeps the fade in its own bottom padding, so a long report never
 * gets clipped; in the idle state the geometry is exactly the drawing's.
 *
 * A server component: it is the static frame (watermark, fade, hint). The two interactive
 * columns come in as `children` from the client `ScanStage`, which owns the scan flow.
 */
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
