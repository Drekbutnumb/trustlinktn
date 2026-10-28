import { setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";

import { ConsoleFrame } from "@/features/staff-console";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type LayoutProps = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function ConsoleLayout({ children, params }: LayoutProps) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  return (
    <Words of="(console)/layout">
      <ConsoleFrame>{children}</ConsoleFrame>
    </Words>
  );
}
