import { useTranslations } from "next-intl";

import { StaggerItem } from "@/components/motion";
import { Chip } from "@/components/ui";
import { cn } from "@/lib/utils";

import { DemoFrame } from "../DemoFrame";

const BUBBLE =
  "max-w-[min(100%,calc(84%+20px))] truncate rounded-md border px-[9px] py-1.5 text-[length:clamp(9px,5.8cqw,11px)] leading-[1.35] text-text";

export function ReplyDemo() {
  const t = useTranslations("journey.demo");

  return (
    <DemoFrame className="@container flex flex-col justify-center gap-1.5">
      <StaggerItem
        as="span"
        order={0}
        className={cn(BUBBLE, "self-start rounded-es-bar border-line-hi bg-panel2")}
      >
        {t.rich("claimBubble", {
          muted: (chunks) => <span className="text-muted">{chunks}</span>,
        })}
      </StaggerItem>

      <StaggerItem
        as="span"
        order={2}
        className={cn(BUBBLE, "self-end rounded-ee-bar border-red-line bg-red/18")}
      >
        {t("replyBubble")}
      </StaggerItem>

      <StaggerItem as="span" order={3} className="max-w-[calc(100%+8px)] self-end">
        <Chip
          variant="neutral"
          className="block truncate text-[length:clamp(8.5px,5.53cqw,10.5px)]"
        >
          {t("replyChip")}
        </Chip>
      </StaggerItem>
    </DemoFrame>
  );
}
