import { useTranslations } from "@/lib/i18n";

import type { SummaryWords } from "../../logic";

/** The words the step summaries and the fee plans need, from the website's namespaces. */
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
