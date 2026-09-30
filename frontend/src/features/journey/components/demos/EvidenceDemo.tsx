import { useTranslations } from "next-intl";

import { StaggerItem } from "@/components/motion";
import { Chip } from "@/components/ui";

import { JOURNEY_DEMO } from "../../facts";
import { DemoBar, DemoCaption, DemoFrame } from "../DemoFrame";

/**
 * Step 1, "Preuves obligatoires": a chat capture, a receipt stacked over it
 * (with the total) and the "obligatoire" chip, rising one after the other.
 */
export function EvidenceDemo() {
  const t = useTranslations("journey.demo");

  return (
    <DemoFrame>
      <StaggerItem
        order={0}
        className="absolute start-3 top-[22px] flex h-[70px] w-24 flex-col gap-[5px] rounded-sm border border-line-hi bg-panel2 p-2"
      >
        <DemoCaption>{t("chatCapture")}</DemoCaption>
        <DemoBar className="w-[62%]" />
        <DemoBar className="w-[82%]" />
        <DemoBar className="w-[44%] bg-red-text" />
      </StaggerItem>

      <StaggerItem
        order={2}
        className="absolute start-[76px] top-2 flex h-[88px] w-[84px] flex-col gap-[5px] rounded-sm border border-line-hi bg-panel p-2 shadow-md"
      >
        <DemoCaption>{t("receipt")}</DemoCaption>
        <DemoBar className="w-[80%]" />
        <DemoBar className="w-[60%]" />
        {/* dir="ltr" keeps "89,500 DT" in order on the Arabic page; self-start keeps the
            amount on the receipt's start edge (a stretched LTR span would align left in RTL). */}
        <span
          dir="ltr"
          className="mt-auto self-start font-mono text-[10.5px] font-semibold text-text"
        >
          {JOURNEY_DEMO.amount}
        </span>
      </StaggerItem>

      <StaggerItem as="span" order={3} className="absolute end-2 bottom-2 inline-flex">
        <Chip variant="accent">{t("required")}</Chip>
      </StaggerItem>
    </DemoFrame>
  );
}
