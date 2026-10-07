import { redirect } from "@/i18n";
import type { Locale } from "@/i18n/routing";
import { moderationHref } from "@/lib/routes";

type PageProps = { params: Promise<{ locale: Locale; id: string }> };

/**
 * `/moderation/appeals/<id>` (what `moderationHref("appeals", id)` builds): the queue page with
 * that appeal opened beside the list.
 */
export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  redirect({
    href: `${moderationHref("appeals")}?id=${encodeURIComponent(decodeURIComponent(id))}`,
    locale,
  });
}
