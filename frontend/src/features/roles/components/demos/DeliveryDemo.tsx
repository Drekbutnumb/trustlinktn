import { useTranslations } from "next-intl";

import { Stagger, StaggerItem } from "@/components/motion";
import { Chip, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import { DemoTag } from "./DemoTag";
import { ROLE_DEMO_FACTS } from "../../data";

/**
 * A storyline row (dot, date, text). From `xl` the text shrinks with the tile when the card is
 * narrower than in the drawing (`cqw` = 1 % of the tile's content width): the drawing's 12px
 * from a 325px content width up, never below 10px.
 */
const ROW =
  "flex items-baseline gap-2 text-[12px] text-text xl:text-[length:clamp(10px,calc(4cqw_-_1px),12px)]";

/** A text of the tile: free to wrap below `xl`, one line (ending with "…" if too long) from `xl`. */
const ONE_LINE = "min-w-0 xl:truncate";

/**
 * "Livraison" mini demo: the storyline of one delivery report against the fictional carrier
 * (ordered on 12/09, marked "Livré" on 15/09 but never received), the two proof chips, the
 * company's reply bubble and the "Un signalement" count. The four lines rise one after another
 * when the card scrolls into view (drawing: `tl-up` … `tl-up4`).
 * Decorative: the card's title, note and link carry the meaning. The "démo" tag sits in the
 * free bottom-start corner (the reply bubble owns the bottom-end one).
 *
 * Sizing: from `xl` (1280px) the tile is the drawing's fixed 156px box, like the two other
 * demos, so the three cards keep the drawing's height. The five lines fill its 130px of content
 * height, so:
 * - line-height is 1.3 (the drawing's `normal` for IBM Plex Sans), not Tailwind's 1.5;
 * - the reply bubble is `78% + 22px` wide at most: the drawing's `max-width: 78%` is content-box
 *   (padding 2 × 10px and border 2 × 1px come on top), while Tailwind is border-box;
 * - every text stays on one line: between 1280 and 1440px the rows and the bubble shrink with
 *   the card (see `ROW`), and a longer translation ends with "…" instead of wrapping and being
 *   cut by the fixed height.
 * Below `xl` (cards too narrow, then one card per row) the texts wrap and the tile grows; the
 * wrapped bubble keeps a border-box 78% so it stays clear of the "démo" tag.
 */
export function DeliveryDemo() {
  const t = useTranslations("roles.delivery.demo");
  const facts = ROLE_DEMO_FACTS.delivery;

  return (
    <Stagger
      aria-hidden="true"
      data-slot="role-demo"
      className="@container relative flex min-h-[156px] flex-col gap-[7px] overflow-hidden rounded-tile border border-line2 bg-input px-3.5 py-3 leading-[1.3] xl:h-[156px]"
    >
      <div className="flex items-center justify-between gap-2 text-[11.5px] text-muted">
        <span className={ONE_LINE}>
          {t.rich("heading", {
            company: facts.company,
            b: (chunks) => <span className="font-semibold text-text">{chunks}</span>,
          })}
        </span>
        {/* Drawing: padding 2px 7px, no border. The Chip has a 1px transparent border. */}
        <Chip variant="warn" className="shrink-0 rounded-tag px-1.5 py-px leading-[1.3]">
          {t("count")}
        </Chip>
      </div>

      <StaggerItem className={ROW}>
        <span className="relative -top-px size-[7px] shrink-0 rounded-full bg-line-hi" />
        <Mono className="shrink-0 text-muted">{facts.orderedOn}</Mono>
        <span className={ONE_LINE}>{t("ordered")}</span>
      </StaggerItem>

      <StaggerItem className={ROW}>
        <span className="relative -top-px size-[7px] shrink-0 rounded-full bg-red [box-shadow:0_0_10px_color-mix(in_srgb,var(--red)_80%,transparent)]" />
        <Mono className="shrink-0 text-muted">{facts.markedDeliveredOn}</Mono>
        <span className={cn(ONE_LINE, "font-semibold")}>{t("marked")}</span>
      </StaggerItem>

      <StaggerItem className="flex gap-1.5 ps-[15px] text-[10.5px] whitespace-nowrap text-text">
        <span className="rounded-tag border border-line-hi bg-panel2 px-[7px] py-[3px]">
          {t("proofCalls")}
        </span>
        <span className="rounded-tag border border-line-hi bg-panel2 px-[7px] py-[3px]">
          {t("proofTracking")}
        </span>
      </StaggerItem>

      <StaggerItem
        as="span"
        className={cn(
          ONE_LINE,
          "max-w-[78%] shrink-0 self-end rounded-md rounded-ee-[2px] border border-red-line bg-red/16 px-2.5 py-1.5 text-[11.5px] leading-[1.35] text-text xl:max-w-[min(100%,calc(78%+22px))] xl:text-[length:clamp(9.5px,3.5cqw,11.5px)]",
        )}
      >
        {t.rich("reply", {
          company: facts.company,
          c: (chunks) => <span className="text-muted">{chunks}</span>,
        })}
      </StaggerItem>

      <DemoTag corner="bottom-start" />
    </Stagger>
  );
}
