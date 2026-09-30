"use client";

import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

import { DerjaLine } from "./DerjaLine";
import { HeroTitle } from "./HeroTitle";
import { LiveEyebrow } from "./LiveEyebrow";
import { ModeSwitch } from "./ModeSwitch";
import { ScanBox, type ScanBoxProps } from "./ScanBox";
import { SignUpLine, type SignUpLineProps } from "./SignUpLine";
import { ScanModeProvider, useOptionalScanMode } from "../hooks/useScanMode";

export interface HeroProps
  extends
    Omit<HTMLAttributes<HTMLDivElement>, "onChange">,
    Pick<ScanBoxProps, "onScan" | "idle" | "loading" | "inputId" | "autoFocus">,
    Pick<SignUpLineProps, "signUpHref" | "whyHref"> {}

/**
 * The left column of the hero (drawing: live eyebrow, H1 with the self-drawing
 * underlines, Derja stamp, mode switch, paste box, helper, sign-up sentence).
 *
 * Renders inside the page's `<ScanModeProvider>` when there is one (so the scan
 * console can share the mode and the query), and provides its own otherwise.
 * The hero section itself (padding, watermark, the console beside it) belongs
 * to the landing page.
 *
 * The column is a size container (`@container`): the title scales with the
 * column's width so that it stays on two lines beside the console (HeroTitle).
 */
export function Hero(props: HeroProps) {
  const shared = useOptionalScanMode();
  if (shared) return <HeroColumn {...props} />;
  return (
    <ScanModeProvider>
      <HeroColumn {...props} />
    </ScanModeProvider>
  );
}

function HeroColumn({
  onScan,
  idle,
  loading,
  inputId,
  autoFocus,
  signUpHref,
  whyHref,
  className,
  ...rest
}: HeroProps) {
  return (
    <div
      data-slot="hero"
      className={cn("@container relative flex min-w-0 grow flex-col gap-4 md:gap-6", className)}
      {...rest}
    >
      <LiveEyebrow className="hidden md:flex" />
      <HeroTitle />
      <DerjaLine />
      <div className="flex max-w-[720px] tl-up3 flex-col gap-3">
        <ModeSwitch />
        <ScanBox
          onScan={onScan}
          idle={idle}
          loading={loading}
          inputId={inputId}
          autoFocus={autoFocus}
        />
      </div>
      <SignUpLine signUpHref={signUpHref} whyHref={whyHref} />
    </div>
  );
}
