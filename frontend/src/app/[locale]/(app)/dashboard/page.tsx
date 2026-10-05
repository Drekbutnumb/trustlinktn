import { redirect } from "@/i18n";
import type { Locale } from "@/i18n/routing";
import { dashboardHref } from "@/lib/routes";

type PageProps = { params: Promise<{ locale: Locale }> };

/** "Ma boutique": its other tabs come with build map slice 9; for now it opens on Produits. */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  redirect({ href: dashboardHref("products"), locale });
}
