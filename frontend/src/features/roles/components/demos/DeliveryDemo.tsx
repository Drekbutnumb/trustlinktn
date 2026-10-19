import { useTranslations } from "next-intl";

import { Stagger, StaggerItem } from "@/components/motion";
import { Chip, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import { DemoTag } from "./DemoTag";
import { ROLE_DEMO_FACTS } from "../../data";

const ROW =
  "flex items-baseline gap-2 text-[12px] text-text xl:text-[length:clamp(10px,calc(4cqw_-_1px),12px)]";

const ONE_LINE = "min-w-0 xl:truncate";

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
