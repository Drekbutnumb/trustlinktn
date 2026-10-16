"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Card, EmptyState, Icon, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { deliveryCompanyHref } from "@/lib/routes";

import { listCompanies, type Company } from "../api";
import { byName, claimCounts } from "../rules";
import { StatsGrid, TierChip } from "./parts";

type State = { status: "loading" } | { status: "error" } | { status: "ready"; items: Company[] };

/**
 * Every active delivery company with its published facts (`GET /lookup/carriers`): the evidence
 * state of the claims against it, how many, and its delivery stats from confirmed orders. In name
 * order: nothing is ranked. One card opens the company (`/delivery?company=<code>`).
 */
export function CompanyList() {
  const t = useTranslations("delivery");
  const locale = useLocale();
  const [state, setState] = useState<State>({ status: "loading" });
  const [round, setRound] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listCompanies(controller.signal).then(
      (items) => setState({ status: "ready", items }),
      () => {
        if (!controller.signal.aborted) setState({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [round]);

  if (state.status === "loading") {
    return (
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[210px] rounded-lg" />
        ))}
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <EmptyState
        align="start"
        title={t("list.error")}
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setState({ status: "loading" });
              setRound((n) => n + 1);
            }}
          >
            {t("retry")}
          </Button>
        }
      />
    );
  }
  if (state.items.length === 0) return <EmptyState title={t("list.empty")} />;

  return (
    <ul
      aria-label={t("list.label")}
      data-testid="delivery-companies"
      className="m-0 grid list-none grid-cols-1 gap-3.5 p-0 sm:grid-cols-2 lg:grid-cols-3"
    >
      {byName(state.items, locale).map((company) => {
        const counts = claimCounts(company.claims);
        return (
          <li key={company.code} className="flex">
            <Card asChild hover padding="md" className="flex w-full flex-col gap-3 rounded-xl">
              <article data-company={company.code}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="m-0 font-display text-[19px] leading-[1.2] font-semibold tracking-[-0.01em]">
                    {company.name}
                  </h2>
                  <TierChip claims={company.claims} />
                </div>
                <p className="m-0 text-[13px] leading-[1.45] text-muted">
                  {counts.total === 0
                    ? t("claims.none")
                    : t("claims.line", {
                        reviewed: counts.reviewed,
                        review: counts.review + counts.final,
                      })}
                </p>
                <StatsGrid stats={company.stats} compact />
                <Link
                  href={deliveryCompanyHref(company.code)}
                  aria-label={t("list.openAria", { name: company.name })}
                  className="mt-auto flex items-center gap-2 text-[14.5px] font-bold text-text after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
                >
                  {t("list.open")}
                  <Icon
                    name="arrowRight"
                    size={15}
                    strokeWidth={2.4}
                    className="tl-arrow group-hover/card:translate-x-1.5 rtl:rotate-180 rtl:group-hover/card:-translate-x-1.5"
                  />
                </Link>
              </article>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
