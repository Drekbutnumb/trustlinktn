import { redirect } from "@/i18n";
import type { Locale } from "@/i18n/routing";
import { moderationHref } from "@/lib/routes";

type PageProps = { params: Promise<{ locale: Locale; id: string }> };

/**
 * `/moderation/stores/<id>` (what `moderationHref("stores", id)` builds): the ownership queue with
 * that verification opened beside the list.
 */
export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  redirect({
    href: `${moderationHref("stores")}?id=${encodeURIComponent(decodeURIComponent(id))}`,
    locale,
  });
}
