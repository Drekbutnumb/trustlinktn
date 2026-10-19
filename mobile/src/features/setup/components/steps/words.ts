import { useTranslations } from "@/lib/i18n";

import type { SummaryWords } from "../../logic";

export function useSummaryWords(): SummaryWords {
  const ts = useTranslations("setup.steps.summary");
  const td = useTranslations("setup.steps.delivery");
  return {
    from: (place) => ts("from", { place }),
    ownRule: ts("ownRule"),
    modeShort: (code) => td(`modes.${code}.short`),
    plan: (code, fee, south) => td(`plans.${code}`, { fee, south }),
  };
}
