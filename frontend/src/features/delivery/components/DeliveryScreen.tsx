"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";

import { COMPANY_PARAM } from "../data";
import { companyParam } from "../rules";
import { CompanyList } from "./CompanyList";
import { CompanyView } from "./CompanyView";

/**
 * "Livraison" (header, phone tab bar, the role card "Voir les sociétés", the assistant; api map
 * 3.2): the delivery companies and their published facts, for everyone, no sign-in. No drawing of
 * its own: the landing's look (the title strip of "Comment on vérifie", glass cards).
 * `?company=<code>` opens one company. Companies only: individual delivery agents are never public.
 */
export function DeliveryScreen() {
  const t = useTranslations("delivery");
  const code = companyParam(useSearchParams().get(COMPANY_PARAM));

  return (
    <main id="main" className="mx-4 flex flex-1 flex-col gap-7 pt-10 pb-16 md:mx-8 lg:mx-16">
      {code ? (
        <CompanyView key={code} code={code} />
      ) : (
        <>
          <header className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-strip border border-line bg-panel py-3.5 ps-4 pe-5 shadow-md backdrop-blur-[14px]">
            <span aria-hidden="true" className="w-1 self-stretch rounded-full bg-red-gradient-v" />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="m-0 text-[12px] font-bold tracking-[0.12em] text-red-text uppercase">
                {t("eyebrow")}
              </p>
              <h1 className="m-0 font-display text-[22px] leading-[1.1] font-semibold tracking-[-0.02em] text-text md:text-[28px]">
                {t("title")}
              </h1>
            </div>
            <span
              aria-hidden="true"
              className="hidden h-px min-w-6 flex-1 bg-[linear-gradient(90deg,var(--line-hi),transparent)] md:block rtl:bg-[linear-gradient(270deg,var(--line-hi),transparent)]"
            />
            <p className="m-0 max-w-[520px] text-[14px] font-medium text-muted">{t("note")}</p>
          </header>

          <CompanyList />

          <aside className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-panel2 px-5 py-4">
            <div className="flex min-w-0 flex-col gap-1">
              <strong className="text-[14.5px]">{t("agents.title")}</strong>
              <p className="m-0 max-w-[640px] text-[13px] leading-[1.5] text-muted">
                {t("agents.text")}
              </p>
            </div>
            <Button asChild variant="secondary">
              <Link href={{ pathname: ROUTES.newClaim, query: { about: "company" } }}>
                <Icon name="flag" size={15} strokeWidth={2.2} />
                {t("agents.report")}
              </Link>
            </Button>
          </aside>
        </>
      )}
    </main>
  );
}
