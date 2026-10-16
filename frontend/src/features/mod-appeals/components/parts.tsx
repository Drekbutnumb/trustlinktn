"use client";

import { CornerBrackets } from "@/components/brand";
import { Button, Icon, type IconName, Kbd } from "@/components/ui";
import { cn } from "@/lib/utils";

/** A status as a neutral outline with its text and a 6 px dot (no amber, no fill). */
export const OUTLINE_CHIP = "border-line-hi bg-transparent text-text";

/**
 * The empty state of the moderator pages (as on "Réclamations"): the viewfinder corners, a 24 px
 * title, one sentence, the red "open the oldest ↵" when there is one, the keys of the list.
 */
export function EmptyCase({
  icon,
  title,
  text,
  action,
  keys,
  testId,
  className,
}: {
  icon: IconName;
  title: string;
  text?: string;
  action?: { label: string; onClick: () => void; testId?: string } | null;
  keys?: readonly { keys: readonly string[]; label: string }[];
  testId?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex min-h-[420px] flex-col items-center justify-center gap-4 rounded-xl border border-line bg-panel p-8 text-center",
        className,
      )}
      data-testid={testId}
    >
      <CornerBrackets state="locked" />
      <span className="grid size-12 place-items-center rounded-tile bg-panel2 text-muted">
        <Icon name={icon} size={22} />
      </span>
      <div>
        <p className="m-0 font-display text-[24px] font-bold tracking-[-0.01em]">{title}</p>
        {text ? (
          <p className="m-0 mt-1 max-w-[440px] text-[13.5px] leading-normal text-muted">{text}</p>
        ) : null}
      </div>
      {action ? (
        <Button onClick={action.onClick} data-testid={action.testId}>
          {action.label}
          <Kbd className="border-on-red/50 text-on-red">↵</Kbd>
        </Button>
      ) : null}
      {keys?.length ? (
        <ul className="m-0 flex list-none flex-wrap justify-center gap-x-4 gap-y-2 p-0 text-[12px] text-muted">
          {keys.map((k) => (
            <li key={k.label} className="inline-flex items-center gap-1.5">
              {k.keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
              {k.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
