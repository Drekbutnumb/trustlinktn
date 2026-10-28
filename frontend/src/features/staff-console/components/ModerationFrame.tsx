"use client";

import { useTranslations } from "next-intl";

import { FramePart, STILL_PARTS } from "@/components/motion";
import { useMe } from "@/lib/api";
import { OutageGate } from "@/lib/load";
import { cn } from "@/lib/utils";

import { type ModCounts, useModCounts } from "../counts";
import { MOD_SECTIONS, MOD_TINT_VAR, type ModSection } from "../sections";
import { HelpButton, type ModHelp, type ModRefresh, RefreshButton } from "../toolbar";
import { AccountLookup } from "./AccountLookup";

export interface ModSub {
  id: string;
  label: string;
  count?: number;
}

export interface ModerationFrameProps {
  section: ModSection;
  children: React.ReactNode;
  titleExtra?: React.ReactNode;
  subs?: readonly ModSub[];
  sub?: string | null;
  onSub?: (id: string) => void;
  filter?: React.ReactNode;
  refresh?: ModRefresh;
  help?: ModHelp;
  actions?: React.ReactNode;
  intro?: React.ReactNode;
  counts?: ModCounts;
  title?: string;
  job?: string;
}

export function ModerationFrame({
  section,
  children,
  titleExtra,
  subs,
  sub,
  onSub,
  filter,
  refresh,
  help,
  actions,
  intro,
  counts: given,
  title,
  job,
}: ModerationFrameProps) {
  const t = useTranslations("shell.moderation");
  const current = MOD_SECTIONS.find((s) => s.id === section);
  const tint = MOD_TINT_VAR[current?.tint ?? "red"];
  const { me } = useMe();
  useModCounts(given, me?.id ?? null, me?.role ?? null);
  return (
    <div
      className="flex flex-col gap-4"
      style={{ "--tint": tint } as React.CSSProperties}
      data-testid="moderation"
      data-section={section}
    >
      <FramePart name={STILL_PARTS.titleBar}>
        <header className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line2 pb-3.5">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--tint)" />
          <h1 className="m-0 font-display text-[24px] font-bold tracking-[-0.02em]">
            {title ?? t(`sections.${section}`)}
          </h1>
          {titleExtra}
          <span className="flex-1" />
          <p className="m-0 max-w-[620px] text-[13px] leading-snug text-muted max-[900px]:basis-full">
            {job ?? t(`jobs.${section}.text`)}
          </p>
        </header>
      </FramePart>
      <FramePart name={STILL_PARTS.toolbar}>
        <div
          role="group"
          aria-label={t("toolbar.aria")}
          className="flex flex-wrap items-center gap-2"
        >
          <AccountLookup />
          <span className="flex-1 max-sm:hidden" />
          {filter}
          {actions}
          {refresh ? <RefreshButton refresh={refresh} /> : null}
          {help ? <HelpButton help={help} refresh={!!refresh} /> : null}
        </div>
      </FramePart>
      <div className="flex min-h-9 flex-wrap items-center gap-3">
        <SubTabs subs={subs} sub={sub} onSub={onSub} />
        {intro}
      </div>
      <OutageGate>{children}</OutageGate>
    </div>
  );
}

function SubTabs({
  subs,
  sub,
  onSub,
}: {
  subs?: readonly ModSub[];
  sub?: string | null;
  onSub?: (id: string) => void;
}) {
  const t = useTranslations("shell.moderation");
  if (!subs?.length) return null;
  return (
    <FramePart name={STILL_PARTS.subNav}>
      <div className="flex h-9 min-w-0">
        <div
          role="group"
          aria-label={t("subsAria")}
          className="inline-flex max-w-full [scrollbar-width:none] gap-0.5 overflow-x-auto rounded-lg border border-line bg-input p-[2px]"
        >
          {subs.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === sub}
              onClick={() => onSub?.(s.id)}
              className={cn(
                "inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-md border-0 px-3 text-[12.5px] font-bold whitespace-nowrap",
                s.id === sub
                  ? "bg-panel text-text shadow-[inset_0_-2px_0_var(--tint)]"
                  : "bg-transparent text-muted hover:text-text",
              )}
              data-testid={`mod-sub-${s.id}`}
            >
              {s.label}
              {s.count ? (
                <span className="font-mono text-[10.5px] text-muted">{s.count}</span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
    </FramePart>
  );
}
