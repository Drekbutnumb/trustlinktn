import { useTranslations } from "next-intl";

import { AnimatedShieldCheck, StaggerItem } from "@/components/motion";
import { Chip } from "@/components/ui";
import { cn } from "@/lib/utils";

import { JOURNEY_DEMO } from "../../facts";
import { DemoFrame } from "../DemoFrame";

/**
 * One of the moderator's two choices.
 *
 * In the drawing (1440 px) the two chips are 201 px wide in a 195 px frame:
 * they run 6 px into the frame's padding. In the five-column row below 1440 px
 * the frame is narrower, so their text shrinks just enough to stay 1 px away
 * from the frame's border (`cqw` = 1 % of the frame's content width: 10.5 px
 * from a 192 px frame up, 8.4 px in the 160 px frame of a 1280 px screen).
 */
const CHOICE =
  "h-[34px] grow justify-center text-[length:clamp(8px,calc(6.44cqw_-_1.87px),10.5px)]";

/**
 * Step 3, "Une personne examine": the AI file lands (shield with a tick that
 * draws itself), its facts next to it, and the moderator's two choices:
 * confirm, or ask for more evidence.
 *
 * Nothing may grow the 118 px frame: the title stays on one line and the facts
 * on three at most (a fourth would push the chips out). In a frame narrower
 * than the drawing's (190 px) both shrink with it, and a longer translation
 * ends with "…".
 *
 * The confidence in the facts line is the one of the AI card's bar
 * (`JOURNEY_DEMO.confidence`), passed to the message as `{confidence}`.
 */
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

      {/* 34px outside: the drawing's chips are 26px of content + 3px padding + 1px border. */}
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
