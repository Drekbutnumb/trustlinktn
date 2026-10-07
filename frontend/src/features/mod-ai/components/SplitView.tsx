"use client";

import type { ReactNode } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * The work view of a queue: the list on the start side, the opened case on the end side (desktop);
 * on a phone the list, then the case with a way back. `open` = a case is opened (its id is in the
 * address).
 */
export function SplitView({
  list,
  detail,
  open,
  onBack,
  backLabel,
  testId,
  listWidth = "360px",
}: {
  list: ReactNode;
  detail: ReactNode;
  open: boolean;
  onBack: () => void;
  backLabel: string;
  testId?: string;
  listWidth?: string;
}) {
  return (
    <div
      className="grid min-h-[560px] grid-cols-[minmax(260px,var(--list-w))_minmax(0,1fr)] overflow-clip rounded-xl border border-line bg-panel max-[900px]:grid-cols-1"
      style={{ "--list-w": listWidth } as React.CSSProperties}
      data-testid={testId}
    >
      <div
        className={cn(
          "flex min-w-0 flex-col border-e border-line2 max-[900px]:border-e-0",
          open && "max-[900px]:hidden",
        )}
      >
        {list}
      </div>
      <div className={cn("flex min-w-0 flex-col", !open && "max-[900px]:hidden")}>
        {open ? (
          <button
            type="button"
            onClick={onBack}
            className="hidden h-10 items-center gap-1.5 border-0 border-b border-line2 bg-transparent px-4 text-start text-[13px] font-bold text-text max-[900px]:flex"
            data-testid="ai-back"
          >
            <Icon name="arrowLeft" size={14} className="rtl:-scale-x-100" />
            {backLabel}
          </button>
        ) : null}
        {detail}
      </div>
    </div>
  );
}

/** The bar of decisions at the bottom of a case: stays in view while the case scrolls. */
export function ActionBar({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div
      className="sticky bottom-0 z-[2] mt-auto flex flex-wrap items-center gap-2 border-t border-line2 bg-panel px-4 py-3 max-[640px]:bottom-16"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

/** The empty right side before a case is opened. */
export function PickHint({ children }: { children: ReactNode }) {
  return (
    <div className="grid flex-1 place-items-center p-8 text-center text-[13px] text-muted">
      {children}
    </div>
  );
}
