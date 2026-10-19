import { useTranslations } from "next-intl";

import { Chip, Icon } from "@/components/ui";

import { DemoFrame } from "../DemoFrame";

export function PublicDemo() {
  const t = useTranslations("journey.demo");
  const face = "tl-face flex items-center justify-center rounded-sm text-[12.5px] font-bold";

  return (
    <DemoFrame className="flex flex-col items-center justify-center gap-2.5 [perspective:600px]">
      <div className="relative h-[34px] w-[176px] tl-flip">
        <span className={`${face} border border-line-hi bg-panel2 text-muted`}>
          {t("underReview")}
        </span>
        <span className={`${face} tl-back bg-red text-on-red shadow-chip`}>
          {t("corroborated")}
        </span>
      </div>

      <div className="flex gap-1.5">
        <Chip variant="neutral">{t("count")}</Chip>
        <Chip variant="neutral">
          <Icon name="lock" size={10} strokeWidth={2.6} />
          {t("privateEvidence")}
        </Chip>
      </div>
    </DemoFrame>
  );
}
