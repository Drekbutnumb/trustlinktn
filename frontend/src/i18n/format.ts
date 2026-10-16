import { useFormatter as useIntlFormatter } from "next-intl";
import { useMemo } from "react";

/** The invisible direction marks Intl puts between the parts of an Arabic date (U+200E/F, U+061C). */
const MARKS = /[‎‏؜]/g;

/**
 * A formatted date without its direction marks. `Intl` writes an Arabic "16/10/2026" as
 * `16‏/10‏/2026` (a right-to-left mark after each part): in a right-to-left line it is drawn
 * `2026/10/16`, and inside a left-to-right piece (a reference line, a mono stamp) it breaks into
 * `102026/16/`. Without the marks the date keeps the order it has in French and English.
 */
export function plainDate(text: string): string {
  return text.replace(MARKS, "");
}

/**
 * next-intl's `useFormatter`, with dates that keep their order in Arabic (`plainDate`). Use it
 * from `@/i18n` for any date shown to a reader; numbers and relative times are next-intl's own.
 */
export function useFormatter(): ReturnType<typeof useIntlFormatter> {
  const format = useIntlFormatter();
  return useMemo(
    () => ({
      ...format,
      dateTime: ((...args: Parameters<typeof format.dateTime>) =>
        plainDate(format.dateTime(...args))) as typeof format.dateTime,
      dateTimeRange: ((...args: Parameters<typeof format.dateTimeRange>) =>
        plainDate(format.dateTimeRange(...args))) as typeof format.dateTimeRange,
    }),
    [format],
  );
}
