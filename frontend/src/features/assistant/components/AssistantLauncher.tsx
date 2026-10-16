import type { ComponentProps } from "react";

import { LogoMark } from "@/components/brand";
import { STILL_PARTS, stillPart } from "@/components/motion";
import { cn, focusRing } from "@/lib/utils";

export interface AssistantLauncherProps extends Omit<ComponentProps<"button">, "children"> {
  /** Accessible name and title (messages: `assistant.button`). Never a sentence. */
  label: string;
  /** Whether the panel is open. */
  expanded: boolean;
  /** id of the panel, referenced while it is open. */
  controls: string;
}

/**
 * The drawing's round help button (`.tl-help`): fixed bottom-right, 50px, glass panel
 * fill, 1px line-hi border, thin red ring (`--shadow-help`), hover lift, the two-links
 * mark (24px, stroke 2.8) and a static green online dot. No motion beyond the hover.
 *
 * From `md` up only. The phone drawing (landing-mobile.dc.html) has no floating button,
 * and for a reason: at 390 px every spot above the tab bar holds something the visitor
 * needs (the button sat on the end of « Partager » in the "Dernier scan" card, and on the
 * gate's call to action in Arabic). Below `md` the button is not displayed (`display:
 * none`, so it leaves the tab order and the accessibility tree too) and the menu sheet
 * carries the assistant instead (`AssistantMenuEntry`). Between `md` and `xl` it sits
 * above the tab bar (`--assistant-offset`, set on <body> by the layout).
 */
export function AssistantLauncher({
  label,
  expanded,
  controls,
  className,
  ...props
}: AssistantLauncherProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      data-slot="assistant-launcher"
      style={stillPart(STILL_PARTS.assistant)}
      className={cn(
        "fixed z-[6] flex size-[50px] tl-help cursor-pointer items-center justify-center rounded-full border border-line-hi bg-panel text-text tl-glass",
        "end-7 bottom-7 max-xl:bottom-[calc(28px+var(--assistant-offset,0px))] max-md:hidden",
        "transition-[transform,scale,box-shadow] duration-200 ease-out active:scale-(--press-scale) motion-reduce:transition-none motion-reduce:active:scale-100",
        focusRing,
        className,
      )}
      {...props}
    >
      <LogoMark size={24} strokeWidth={2.8} />
      <span
        aria-hidden="true"
        data-slot="assistant-online"
        className="absolute end-[3px] top-[3px] size-2.5 rounded-full border-2 border-panel bg-green"
      />
    </button>
  );
}
