/**
 * Test helpers for the hero feature: render inside next-intl (French catalog)
 * and a ScanModeProvider, as the landing page does.
 */
import { render, type RenderOptions } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { ScanModeProvider, type ScanModeProviderProps } from "../hooks/useScanMode";

export const messages = { fr, en } as const;
export type TestLocale = keyof typeof messages;

export interface RenderHeroOptions extends Omit<RenderOptions, "wrapper"> {
  locale?: TestLocale;
  /** Omit to render without any ScanModeProvider (Hero then provides its own). */
  provider?: Omit<ScanModeProviderProps, "children"> | false;
}

export function IntlWrapper({
  locale = "fr",
  children,
}: {
  locale?: TestLocale;
  children: ReactNode;
}) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="Africa/Tunis">
      {children}
    </NextIntlClientProvider>
  );
}

export function renderHero(
  ui: ReactElement,
  { locale = "fr", provider = {}, ...options }: RenderHeroOptions = {},
) {
  return render(ui, {
    ...options,
    wrapper: ({ children }) => (
      <IntlWrapper locale={locale}>
        {provider === false ? (
          children
        ) : (
          <ScanModeProvider {...provider}>{children}</ScanModeProvider>
        )}
      </IntlWrapper>
    ),
  });
}
