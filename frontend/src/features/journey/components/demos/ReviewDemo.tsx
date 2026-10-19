import { useTranslations } from "next-intl";

import { AnimatedShieldCheck, StaggerItem } from "@/components/motion";
import { Chip } from "@/components/ui";
import { cn } from "@/lib/utils";

import { JOURNEY_DEMO } from "../../facts";
import { DemoFrame } from "../DemoFrame";

const CHOICE =
  "h-[34px] grow justify-center text-[length:clamp(8px,calc(6.44cqw_-_1.87px),10.5px)]";

export function ReviewDemo() {
  const t = useTranslations("journey.demo");

  return (
    <DemoFrame className="@container flex flex-col gap-2">
      <div className="flex items-center gap-2.5">
        <AnimatedShieldCheck size={40} trigger="inView" className="shrink-0" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-[length:clamp(10px,6.32cqw,12px)] font-bold text-text">
            {t("fileReceived")}
          </span>
          <span className="line-clamp-3 text-[length:clamp(8.5px,5.53cqw,10.5px)] leading-[1.3] text-muted">
            {t("fileFacts", { confidence: JOURNEY_DEMO.confidence })}
          </span>
        </div>
      </div>

      <div className="mt-auto flex gap-1.5">
        <StaggerItem order={2} className="flex grow">
          <Chip variant="green" className={cn(CHOICE, "border-green/35")}>
            {t("confirm")}
          </Chip>
        </StaggerItem>
        <StaggerItem order={3} className="flex grow">
          <Chip variant="neutral" className={CHOICE}>
            {t("askEvidence")}
          </Chip>
        </StaggerItem>
      </div>
    </DemoFrame>
  );
}
