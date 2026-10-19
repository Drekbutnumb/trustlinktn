import { useTranslations } from "next-intl";
import type { HTMLAttributes } from "react";

import { DerjaStamp } from "@/components/brand";
import { cn } from "@/lib/utils";

export type DerjaLineProps = HTMLAttributes<HTMLDivElement>;

export function DerjaLine({ className, ...rest }: DerjaLineProps) {
  const t = useTranslations("hero");
  return (
    <div
      data-slot="derja-line"
      className={cn("flex tl-up3 items-baseline gap-3 md:items-center md:gap-[18px]", className)}
      {...rest}
    >
      <span className="hidden md:inline-flex">
        <DerjaStamp>{t("derja.stamp")}</DerjaStamp>
      </span>
      <span dir="rtl" lang="ar" className="font-arabic text-xl font-semibold md:hidden">
        {t("derja.stamp")}
      </span>
      <span dir="ltr" lang="aeb-Latn" className="text-sm font-medium text-muted md:text-[15px]">
        {t("derja.latin")}
      </span>
    </div>
  );
}
