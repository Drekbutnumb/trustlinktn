"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { scanReportHref } from "@/lib/routes";

import { sharedReport } from "../api";
import { SHARED_COUNTS } from "../data";
import { useOnce } from "../hooks/useOnce";
import styles from "../public-links.module.css";
import { linkFailure } from "../rules";
import { Block, Failure, Loading, StoreHead, TierLine, Tile } from "./parts";

/**
 * `/check/s/<code>`: what "Partager" on a store's report copies (`POST /lookup/store/share`). A
 * neutral preview anyone can open (`GET /public/checks/{code}`): the store, the state of the
 * evidence, four counts and when they were read; never evidence, a person or a claim's words.
 * "Voir le rapport complet" opens Vérifier on the store's link.
 */
export function SharedReportScreen({ code }: { code: string }) {
  const t = useTranslations("publicLinks.shared");
  const common = useTranslations("publicLinks.common");
  const format = useFormatter();
  const report = useOnce(code, sharedReport);

  return (
    <AppPage title={t("title")} narrow>
      <div className="mt-6 flex flex-col gap-4" data-testid="shared-report">
        <p className="m-0 max-w-[64ch] text-[14.5px] leading-[1.6] text-muted">{t("lead")}</p>
        {report.status === "loading" ? (
          <Loading />
        ) : report.status === "failed" ? (
          <Failure
            failure={linkFailure(report.error)}
            error={report.error}
            gone={{ title: t("goneTitle"), text: t("goneText") }}
            onRetry={report.reload}
          />
        ) : (
          <>
            <section className="rounded-lg border border-line bg-panel px-[18px] py-4">
              <StoreHead
                store={report.data.store}
                kind={report.data.store.verified ? report.data.store.verification_kind : null}
              />
            </section>
            <Block k={t("stateK")}>
              <TierLine tier={report.data.tier} />
            </Block>
            <Block k={t("countsK")}>
              <div className={styles.tiles}>
                {SHARED_COUNTS.map((key) => (
                  <Tile
                    key={key}
                    v={report.data.counts[key]}
                    l={t(`counts.${key}`)}
                    testId={`shared-count-${key}`}
                  />
                ))}
              </div>
              <p className="mt-3 mb-0 font-mono text-[12px] text-muted" data-testid="shared-as-of">
                {t("asOf", {
                  date: format.dateTime(new Date(report.data.as_of), {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                })}
              </p>
            </Block>
            <div className="flex flex-wrap items-center gap-3 border-t border-line2 pt-4 text-[13px] text-muted">
              <span className="min-w-[220px] flex-1">{t("note")}</span>
              <Button asChild>
                <Link href={scanReportHref(report.data.store.url)} data-testid="shared-full">
                  {common("fullReport")}
                </Link>
              </Button>
            </div>
          </>
        )}
      </div>
    </AppPage>
  );
}
