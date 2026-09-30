"use client";

import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { LogoMark } from "@/components/brand";
import { cn } from "@/lib/utils";

import { assistantPanel, useAssistantPanel } from "../hooks/panelStore";

export type AssistantMenuEntryProps = Omit<ComponentProps<"button">, "children" | "type">;

/**
 * The assistant's door on phones: a row for the menu sheet, in the style of its links
 * (48 px, 17 px semibold), with the two-links mark and the green online dot of the round
 * button. Pass it to the header from the layout (`<SiteHeader menuExtra={…} />`).
 *
 * Why: the phone drawing has no floating button, and below `md` a fixed 50 px circle
 * always covers something (see `AssistantLauncher`), so the round button is not displayed
 * there. This row is the other way round: displayed below `md` only.
 *
 * Same rules as the round button: nothing until the module probe answered (`offered` is
 * written by the mounted `AssistantBubble`), nothing once a call said the module is off,
 * and no sentence, only the name. A click opens the chat panel; the sheet closes itself
 * (a click inside its extra entries closes it, like its links).
 */
export function AssistantMenuEntry({ className, onClick, ...props }: AssistantMenuEntryProps) {
  const t = useTranslations("assistant");
  const { offered } = useAssistantPanel();

  if (!offered) return null;

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      data-slot="assistant-menu-entry"
      className={cn(
        "flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-md bg-transparent px-3.5 text-start text-[17px] font-semibold text-muted hover:bg-panel2 hover:text-text md:hidden",
        className,
      )}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) assistantPanel.setOpen(true);
      }}
      {...props}
    >
      <span className="relative flex text-text">
        <LogoMark size={22} strokeWidth={2.8} />
        <span
          aria-hidden="true"
          data-slot="assistant-online"
          className="absolute -end-1 -top-0.5 size-2 rounded-full bg-green"
        />
      </span>
      {t("button")}
    </button>
  );
}
