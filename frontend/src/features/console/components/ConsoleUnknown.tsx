import { useTranslations } from "next-intl";

import type { ScanMode } from "../types";

/** "Entrée non reconnue" (buyer) / "Entrez le numéro complet" (store). */
export function ConsoleUnknown({ mode }: { mode: ScanMode }) {
  const t = useTranslations("console");
  return (
    <div className="flex tl-up flex-col gap-2.5 px-6 pt-3.5 pb-5">
      <span className="font-display text-[19px] font-bold">{t(`unknown.${mode}.title`)}</span>
      <span className="text-[13.5px] leading-[1.5] text-muted">{t(`unknown.${mode}.text`)}</span>
    </div>
  );
}
