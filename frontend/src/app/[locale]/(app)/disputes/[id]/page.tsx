import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { DisputeScreen } from "@/features/dispute";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "dispute.screen" });
  const ref = decodeURIComponent(id);
  // A public case number names the page; a claim id (a private link) does not.
  return { title: /^TL-/i.test(ref) ? `${t("title")} ${ref.slice(0, 20)}` : t("title") };
}

/**
 * One dispute (docs/design/dispute-desktop.dc.html, build map section 2): by the parties' claim id
 * (originals) or by its public case number (masked, readable signed out).
 */
export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <DisputeScreen id={decodeURIComponent(id)} />
    </PageTransition>
  );
}
