import { redirect } from "@/i18n";
import type { Locale } from "@/i18n/routing";
import { ROUTES } from "@/lib/routes";

type PageProps = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const KEPT = ["community", "subject"] as const;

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
