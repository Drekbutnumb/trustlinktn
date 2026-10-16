import { redirect } from "@/i18n";
import type { Locale } from "@/i18n/routing";
import { ROUTES } from "@/lib/routes";

type PageProps = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** What the communities view of the home reads from the address, kept on the way there. */
const KEPT = ["community", "subject"] as const;

/**
 * "Communautés" (left menu, phone bar, landing header, set-up card, assistant): the communities
 * live in the home since decisions "Communautés merged into the home", so this address sends on
 * to `/home?feed=community` in the same language, with `?community=<slug>` and `?subject=` kept.
 */
export default async function Page({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const asked = await searchParams;
  const query: Record<string, string> = { feed: "community" };
  for (const key of KEPT) {
    const value = asked[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) query[key] = first;
  }
  redirect({ href: { pathname: ROUTES.home, query }, locale });
}
