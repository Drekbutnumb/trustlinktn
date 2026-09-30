import { useTranslations } from "next-intl";
import type { HTMLAttributes } from "react";

import { DerjaStamp } from "@/components/brand";
import { cn } from "@/lib/utils";

export type DerjaLineProps = HTMLAttributes<HTMLDivElement>;

/**
 * The Derja line: the rotated red stamp with the Arabic motto and its Latin
 * transliteration next to it (desktop). On the phone the drawing shows the
 * Arabic text plain, on the same baseline as the transliteration.
 */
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
      {/* Latin transliteration (Tunisian Arabic in Latin script): dir="ltr" keeps its full
          stop at the end on the Arabic page, lang tells screen readers it is not Arabic script. */}
      <span dir="ltr" lang="aeb-Latn" className="text-sm font-medium text-muted md:text-[15px]">
        {t("derja.latin")}
      </span>
    </div>
  );
}
