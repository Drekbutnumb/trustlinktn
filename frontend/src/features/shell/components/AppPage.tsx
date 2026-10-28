"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { FramePart, STILL_PARTS } from "@/components/motion";
import { ThemeToggle } from "@/components/theme";
import { LanguageSwitch } from "@/i18n";
import { cn } from "@/lib/utils";

import { useFrame } from "./AppFrame";
import { Bell } from "./Bell";

export interface AppPageProps {
  title: string;
  titleLead?: ReactNode;
  titleExtra?: ReactNode;
  titleHidden?: boolean;
  aside?: ReactNode;
  narrow?: boolean;
  children?: ReactNode;
}

const RULE =
  "before:pointer-events-none before:absolute before:inset-y-0 before:-start-[18px] before:w-px before:bg-[linear-gradient(180deg,transparent_0,var(--line)_120px,var(--line)_calc(100%-160px),transparent_100%)] max-[1180px]:before:-start-3.5 max-[900px]:before:-start-[9px] max-[640px]:before:hidden group-data-[staff]/frame:before:hidden";

const ROW_LINE =
  "bg-[linear-gradient(90deg,transparent,var(--line)_12%,var(--line)_88%,transparent)] bg-[length:100%_1px] bg-bottom bg-no-repeat";

export function AppPage({
  title,
  titleLead,
  titleExtra,
  titleHidden,
  aside,
  narrow,
  children,
}: AppPageProps) {
  const t = useTranslations("shell.controls");
  const frame = useFrame();
  const controls = (
    <div className="flex shrink-0 items-center justify-end gap-2.5">
      <LanguageSwitch className="bg-panel" />
      <ThemeToggle label={t("theme")} className="size-10 bg-panel" />
      {frame.account ? (
        <Bell unread={frame.counters?.notifications_unread ?? 0} onChanged={frame.reloadCounters} />
      ) : null}
    </div>
  );

  const titleRow = (
    <FramePart name={STILL_PARTS.titleBar}>
      <header className="pt-[26px]">
        <div
          className={cn(
            "flex min-h-10 flex-wrap items-center justify-between gap-4 pb-3.5 min-[641px]:flex-nowrap",
            ROW_LINE,
          )}
        >
          <div
            className={cn(
              "flex min-w-0 flex-wrap gap-x-3 gap-y-2 min-[641px]:flex-1",
              titleLead ? "items-center" : "items-baseline",
            )}
          >
            {titleLead}
            {titleHidden ? null : (
              <h1 className="m-0 font-display text-[24px] font-bold tracking-[-0.02em]">{title}</h1>
            )}
            {titleExtra}
          </div>
          {aside ? (
            <div className="shrink-0 min-[1181px]:hidden">{controls}</div>
          ) : (
            <FramePart name={STILL_PARTS.controls}>{controls}</FramePart>
          )}
        </div>
      </header>
    </FramePart>
  );

  if (!aside) {
    return (
      <main id="main" className={cn("relative min-w-0 pb-24", narrow && "max-w-[960px]", RULE)}>
        {titleRow}
        {children}
      </main>
    );
  }

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_336px] gap-9 max-[1180px]:grid-cols-[minmax(0,1fr)]">
      <main
        id="main"
        className={cn(
          "relative min-w-0 pb-24 after:pointer-events-none after:absolute after:inset-y-0 after:-end-[18px] after:w-px after:bg-[linear-gradient(180deg,transparent_0,var(--line)_120px,var(--line)_calc(100%-160px),transparent_100%)] max-[1180px]:after:hidden",
          RULE,
        )}
      >
        {titleRow}
        {children}
      </main>
      <aside className="sticky top-0 box-border flex max-h-svh min-w-0 flex-col gap-4 self-start pt-[26px] max-[1180px]:hidden">
        <FramePart name={STILL_PARTS.controls}>
          <div className={cn("min-h-10 pb-3.5", ROW_LINE)}>{controls}</div>
        </FramePart>
        <div className="-mx-2.5 flex min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--line-hi)_transparent] flex-col gap-4 overflow-x-hidden overflow-y-auto px-2.5 pt-[3px] pb-10 [&>*]:shrink-0">
          {aside}
        </div>
      </aside>
    </div>
  );
}
