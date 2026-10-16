"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { settingsHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { KEPT_FACTS, WHO_SEES, type Viewer } from "../data";
import { FactList, InfoPage, InfoSection } from "./parts";

/** How a viewer chip looks: "Personne" is the one dashed chip. */
const VIEWER_CHIP = (v: Viewer) =>
  cn(
    "inline-flex h-6 items-center rounded-full px-2 text-[11.5px] font-bold whitespace-nowrap",
    v === "nobody"
      ? "border border-dashed border-line-hi text-muted"
      : v === "everyone"
        ? "border border-line-hi bg-panel2 text-text"
        : "border border-line text-text",
  );

/**
 * "Confidentialité" (`/privacy`, the footer of the drawings home, orders and post): who sees what,
 * as the hard rules say it (CLAUDE.md): the originals, the masked copies, a member's number, the
 * buyer report, a buyer's record, a store's facts record, the conversations; how it is kept; where
 * to export or delete one's data.
 */
export function PrivacyScreen() {
  const t = useTranslations("info.privacy");
  const sections = [
    { id: "privacy-who", label: t("whoK") },
    { id: "privacy-kept", label: t("keptK") },
    { id: "privacy-data", label: t("dataK") },
  ];
  return (
    <InfoPage page="privacy" title={t("title")} lead={t("lead")} sections={sections}>
      <InfoSection id="privacy-who" kicker={t("whoKicker")} title={t("whoK")}>
        <ul className="m-0 mt-3 flex list-none flex-col p-0" data-testid="privacy-rows">
          {WHO_SEES.map((row) => (
            <li
              key={row.key}
              className="grid grid-cols-[22px_minmax(0,1fr)] gap-x-3 border-t border-line2 py-3 first:border-t-0 first:pt-1"
              data-row={row.key}
            >
              <Icon name={row.icon} size={16} className="mt-[3px] text-muted" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  <strong className="text-[14.5px]">{t(`rows.${row.key}.k`)}</strong>
                  <span className="flex flex-wrap gap-1.5" aria-label={t("whoAria")}>
                    {row.who.map((v) => (
                      <span key={v} className={VIEWER_CHIP(v)}>
                        {t(`who.${v}`)}
                      </span>
                    ))}
                  </span>
                </div>
                <p className="m-0 mt-1 text-[13.5px] leading-[1.55] text-text-soft">
                  {t(`rows.${row.key}.v`)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </InfoSection>

      <InfoSection id="privacy-kept" kicker={t("keptKicker")} title={t("keptK")}>
        <FactList icon="lock" items={KEPT_FACTS.map((k) => ({ key: k, text: t(`kept.${k}`) }))} />
      </InfoSection>

      <InfoSection id="privacy-data" kicker={t("dataKicker")} title={t("dataK")}>
        <p className="m-0 mt-2 text-[14px] leading-[1.55] text-text-soft">{t("data.text")}</p>
        <Link
          href={settingsHref("privacy")}
          className="mt-2.5 inline-block text-[13.5px] font-bold text-text"
        >
          {t("data.link")} ›
        </Link>
      </InfoSection>

      <p className="m-0 px-1 text-[12.5px] leading-[1.5] text-muted">{t("rule")}</p>
    </InfoPage>
  );
}
