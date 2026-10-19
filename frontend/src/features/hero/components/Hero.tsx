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
