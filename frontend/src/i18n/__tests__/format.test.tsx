import { renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { plainDate, useFormatter } from "../format";

const at = new Date("2026-10-16T12:00:00Z");

function formatterFor(locale: "fr" | "ar" | "en") {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="Africa/Tunis">
      {children}
    </NextIntlClientProvider>
  );
  return renderHook(() => useFormatter(), { wrapper }).result.current;
}

describe("plainDate / useFormatter", () => {
  it("drops the direction marks Intl puts in an Arabic date", () => {
    expect(plainDate("16‏/10‏/2026")).toBe("16/10/2026");
    expect(plainDate("16/10/2026")).toBe("16/10/2026");
  });

  it("an Arabic date keeps its order; other formats are next-intl's", () => {
    const ar = formatterFor("ar");
    const day = ar.dateTime(at, { day: "2-digit", month: "2-digit", year: "numeric" });
    expect(day).not.toMatch(/[‎‏؜]/);
    expect(formatterFor("fr").dateTime(at, { day: "2-digit", month: "2-digit" })).toBe("16/10");
    expect(typeof ar.number(3)).toBe("string");
  });
});
