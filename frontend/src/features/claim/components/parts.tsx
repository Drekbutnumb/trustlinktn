"use client";

import { cn } from "@/lib/utils";

/** One part of the window ("1 · Qui"...): a red edge until it is done. */
export function Step({
  n,
  title,
  done,
  summary,
  warn,
  id,
  guide,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  summary?: string;
  /** The summary says something is still to do (masking left...). */
  warn?: boolean;
  id?: string;
  /** The guide lights this part up (`data-guide`, docs/contracts/guide.md). */
  guide?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      data-guide={guide}
      aria-labelledby={`step-${n}`}
      className="rounded-xl border border-line bg-panel px-4 py-3.5"
      style={done ? undefined : { boxShadow: "inset 3px 0 0 var(--red)" }}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full border text-[13px] font-bold",
            done ? "border-green bg-green text-bg" : "border-red-text text-red-text",
          )}
        >
          {done ? "✓" : n}
        </span>
        <h2 id={`step-${n}`} className="m-0 font-display text-[17px] font-bold">
          {title}
        </h2>
        {summary ? (
          <span
            className={cn(
              "min-w-0 truncate text-[13px]",
              warn ? "font-bold text-warn-text" : "text-muted",
            )}
          >
            {summary}
          </span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** A small mono heading with a fading rule ("QUI VERRA QUOI", "CE QUI EST DEMANDÉ"). */
export function Rule({ children, tone }: { children: React.ReactNode; tone?: "muted" | "green" }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={cn(
          "font-mono text-[10.5px] font-semibold tracking-[0.12em]",
          tone === "green" ? "text-green" : tone === "muted" ? "text-muted" : "text-faint",
        )}
      >
        {children}
      </span>
      <span
        aria-hidden
        className="h-px flex-1 bg-[linear-gradient(90deg,var(--line),transparent)]"
      />
    </div>
  );
}

/** A pill of a choice ("Une boutique", "D17"...): pressed = filled. */
export function Pill({
  on,
  onClick,
  small,
  children,
  testId,
}: {
  on: boolean;
  onClick: () => void;
  small?: boolean;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-bold",
        small ? "h-8 px-3 text-[12.5px]" : "h-9 px-3.5 text-[13px]",
        on ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
      )}
    >
      {children}
    </button>
  );
}

/** The masked look (stripes in the mask tokens), as on public disputes. */
export const MASK_STRIPES =
  "bg-[repeating-linear-gradient(135deg,var(--mask)_0_5px,var(--mask2)_5px_8px)]";
