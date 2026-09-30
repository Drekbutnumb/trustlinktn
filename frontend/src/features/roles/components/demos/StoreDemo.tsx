import { useTranslations } from "next-intl";

import { Chip, Icon, Mono } from "@/components/ui";

import { DemoTag } from "./DemoTag";
import { ROLE_DEMO_FACTS } from "../../data";

/**
 * "Boutiques" mini demo: an order card that flips every 6 s (drawing: `.tl-flip`, inside a
 * 800px perspective) to the buyer report, with the green "Propriétaire vérifié" chip.
 * The back face is the verified store's private report: reviewed facts only (count, different
 * stores, delivered orders), watermarked; never who reported, never the evidence.
 * Decorative: the card's title and link carry the meaning. Each face carries its own "démo"
 * tag (bottom-end, the free corner on both faces) so it flips with the face instead of
 * fighting the 3D transform as a sibling would.
 */
export function StoreDemo() {
  const t = useTranslations("roles.stores.demo");
  const facts = ROLE_DEMO_FACTS.stores;

  return (
    <div
      aria-hidden="true"
      data-slot="role-demo"
      className="relative h-[156px] [perspective:800px]"
    >
      <div className="relative size-full tl-flip">
        <div
          data-face="order"
          className="tl-face flex flex-col gap-2 rounded-tile border border-line2 bg-input p-3.5"
        >
          <div className="flex justify-between gap-2 text-[11.5px] text-muted">
            <span>{t("order")}</span>
            <Mono className="font-semibold text-text">{facts.buyerNumber}</Mono>
          </div>
          <span className="text-[14.5px] font-bold text-text">{t("item")}</span>
          <div className="flex gap-1.5 text-[11.5px]">
            <span className="rounded-xs border border-line-hi bg-panel2 px-2 py-1 text-text">
              {ROLE_DEMO_FACTS.delivery.company}
            </span>
            <span className="rounded-xs bg-whatsapp/16 px-2 py-1 font-bold text-green">
              {t("confirmed")}
            </span>
          </div>
          <span className="mt-auto text-[11.5px] text-muted">{t("checking")}</span>
          <DemoTag corner="bottom-end" />
        </div>

        <div
          data-face="report"
          className="tl-face flex tl-back flex-col gap-2 rounded-tile border border-red-line bg-input p-3.5"
        >
          <div className="flex justify-between gap-2 text-[11.5px] text-muted">
            <span>{t("report")}</span>
            <span className="font-mono">{t("watermark", { code: facts.watermark })}</span>
          </div>
          <span className="text-[14.5px] font-bold text-text">
            {t("refused", { refused: facts.refusedParcels, stores: facts.differentStores })}
          </span>
          <span className="text-[12.5px] text-muted">
            {t("delivered", { count: facts.deliveredOrders })}
          </span>
          <Chip
            variant="green"
            className="mt-auto gap-1.5 self-start rounded-[7px] px-[9px] py-[5px] text-[11.5px]"
          >
            <Icon name="check" size={12} strokeWidth={3} />
            {t("verified")}
          </Chip>
          <DemoTag corner="bottom-end" />
        </div>
      </div>
    </div>
  );
}
