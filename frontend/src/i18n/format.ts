import { useFormatter as useIntlFormatter } from "next-intl";
import { useMemo } from "react";

const MARKS = /[‎‏؜]/g;

export function plainDate(text: string): string {
  return text.replace(MARKS, "");
}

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
