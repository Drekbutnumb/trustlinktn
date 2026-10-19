import { getTranslations } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { buttonVariants, Card } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

export default async function NotFound() {
  const t = await getTranslations("errors.notFound");
  const tActions = await getTranslations("common.actions");

  return (
    <PageTransition>
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-16">
        <Card padding="lg" className="flex w-full max-w-md flex-col gap-3">
          <span className="font-mono text-xs tracking-[0.06em] text-faint">{t("code")}</span>
          <h1 className="font-display text-2xl font-bold tracking-tight">{t("title")}</h1>
          <p className="text-sm leading-relaxed text-muted">{t("text")}</p>
          <Link
            href={ROUTES.landing}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-2 self-start")}
          >
            {tActions("backHome")}
          </Link>
        </Card>
      </main>
    </PageTransition>
  );
}
