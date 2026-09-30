import { useTranslations } from "next-intl";

import { StaggerItem } from "@/components/motion";
import { Chip } from "@/components/ui";
import { cn } from "@/lib/utils";

import { DemoFrame } from "../DemoFrame";

/**
 * One chat bubble.
 *
 * Width: the drawing's `max-width: 84%` is a content-box limit, so the real
 * limit is 84 % + 18 px of padding + 2 px of border (never more than the frame).
 *
 * One line, always: two wrapped bubbles and the chip do not fit the 118 px
 * frame. In the five-column row below 1440 px the frame is narrower than in the
 * drawing, so the text shrinks with it (`cqw` = 1 % of the frame's content
 * width; 11 px from a 190 px frame up); a longer translation ends with "…"
 * instead of pushing the content out of the frame.
 */
const BUBBLE =
  "max-w-[min(100%,calc(84%+20px))] truncate rounded-md border px-[9px] py-1.5 text-[length:clamp(9px,5.8cqw,11px)] leading-[1.35] text-text";

/**
 * Step 4, "Droit de réponse": the buyer's claim bubble, the store's reply
 * bubble (red tint) and the "preuve jointe" chip. Both bubbles keep their
 * tail on the speaker's side in either text direction.
 */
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

      {/* Same rule for the chip. A longer translation may use 8 of the frame's 10 px of padding. */}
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
