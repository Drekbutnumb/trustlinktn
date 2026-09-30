import { useTranslations } from "next-intl";

import { Reveal } from "@/components/motion";
import { Icon, Mono } from "@/components/ui";

import { DemoTag } from "./DemoTag";
import { ROLE_DEMO_FACTS } from "../../data";

/**
 * "Acheteurs" mini demo: a WhatsApp-style chat from an unknown number, with the red
 * "Scanner ce numéro" chip nudging up and down (drawing: `.tl-nudge`, 2.2 s).
 * Decorative: the card's title and link carry the meaning. The "démo" tag sits in the free
 * bottom-start corner (the nudge chip owns the bottom-end one).
 */
export function BuyerDemo() {
  const t = useTranslations("roles.buyers.demo");

  return (
    <div
      aria-hidden="true"
      data-slot="role-demo"
      className="relative flex h-[156px] flex-col gap-2 overflow-hidden rounded-tile border border-line2 bg-input p-3.5"
    >
      <div className="flex items-center gap-2 text-[11.5px] text-muted">
        <span className="size-[22px] shrink-0 rounded-full border border-line-hi bg-panel2" />
        <Mono className="font-semibold whitespace-nowrap text-text">
          {ROLE_DEMO_FACTS.buyers.chatNumber}
        </Mono>
        <span className="min-w-0 truncate">· {t("unknown")}</span>
        <span className="ms-auto shrink-0 rounded-tag bg-panel2 px-[7px] py-0.5 text-[10.5px]">
          {t("channel")}
        </span>
      </div>

      <Reveal
        as="span"
        className="max-w-[85%] self-start rounded-md rounded-es-[2px] border border-line-hi bg-panel2 px-2.5 py-2 text-[12.5px] leading-[1.4] text-text"
      >
        {t("message")}
      </Reveal>

      <span className="absolute end-3 bottom-3 flex tl-nudge items-center gap-1.5 rounded-pill bg-red px-[11px] py-2 text-[12.5px] font-bold text-on-red [box-shadow:0_8px_22px_color-mix(in_srgb,var(--red)_42%,transparent)]">
        <Icon name="search" size={13} strokeWidth={2.6} />
        {t("nudge")}
      </span>

      <DemoTag corner="bottom-start" />
    </div>
  );
}
