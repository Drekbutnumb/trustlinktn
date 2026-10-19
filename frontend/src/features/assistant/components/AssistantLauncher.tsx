import type { ComponentProps } from "react";

import { LogoMark } from "@/components/brand";
import { STILL_PARTS, stillPart } from "@/components/motion";
import { cn, focusRing } from "@/lib/utils";

export interface AssistantLauncherProps extends Omit<ComponentProps<"button">, "children"> {
  label: string;
  expanded: boolean;
  controls: string;
}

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
