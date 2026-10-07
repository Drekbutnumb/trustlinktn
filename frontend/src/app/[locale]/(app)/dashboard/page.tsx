import { redirect } from "@/i18n";
import type { Locale } from "@/i18n/routing";
import { dashboardHref } from "@/lib/routes";

type PageProps = { params: Promise<{ locale: Locale }> };

/** "Ma boutique" opens on Aujourd'hui (the queue of the day). */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  redirect({ href: dashboardHref("today"), locale });
}
