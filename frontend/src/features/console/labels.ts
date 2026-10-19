import { useLocale, useTranslations } from "next-intl";

import type { Reference, Tier } from "@/lib/api";
import { lookupName } from "@/lib/lookups";

import {
  REPORT_TILES,
  humanizeCode,
  isClaimStatus,
  isKnownClaimType,
  isKnownOutcome,
  type TileId,
} from "./data";
import type { ReportView } from "./types";

export type ConsoleT = ReturnType<typeof useTranslations<"console">>;

export function tierText(t: ConsoleT, tier: Tier, count: number): string {
  switch (tier) {
    case "under_review":
      return t("tiers.under_review.text", { count });
    case "under_final_review":
      return t("tiers.under_final_review.text", { count });
    case "single_report":
      return t("tiers.single_report.text", { count });
    case "multiple_reports":
      return t("tiers.multiple_reports.text", { count });
    case "corroborated":
      return t("tiers.corroborated.text", { count });
    case "no_reports":
      return t("tiers.no_reports.text");
    case "disputed":
      return t("tiers.disputed.text");
    case "resolved":
      return t("tiers.resolved.text");
  }
}

export function tileLabel(
  t: ConsoleT,
  id: TileId,
  count: number,
  view: ReportView,
  separator: string,
): string {
  switch (id) {
    case "replies":
      if (view.reviewed === 0) return t("report.tiles.noReviewed");
      if (view.settled > 0) {
        return `${t("report.tiles.replies")}${separator}${t("report.settled", { count: view.settled })}`;
      }
      return t("report.tiles.replies");
    case "orders":
      return t("report.tiles.orders");
    case "nameChanges":
      return t("report.tiles.nameChanges", { count });
    case "photos":
      return t("report.tiles.photos");
  }
}

export function shareFacts(t: ConsoleT, view: ReportView): string[] {
  const facts: string[] = [];
  for (const tile of REPORT_TILES) {
    switch (tile.id) {
      case "replies":
        if (view.reviewed === 0) break;
        facts.push(
          t("report.shareFacts.replies", { answered: view.answered, total: view.reviewed }),
        );
        if (view.settled > 0) facts.push(t("report.settled", { count: view.settled }));
        break;
      case "orders":
        facts.push(t("report.shareFacts.orders", { count: view.ordersConfirmed }));
        break;
      case "nameChanges":
        facts.push(t("report.shareFacts.nameChanges", { count: view.nameChanges }));
        break;
      case "photos":
        if (view.photosIndexed === 0) break;
        facts.push(
          t("report.shareFacts.photos", {
            also: view.photosAlsoOnOtherStores,
            indexed: view.photosIndexed,
          }),
        );
        break;
    }
  }
  return facts;
}

export function compactFacts(t: ConsoleT, view: ReportView, separator: string): string {
  const pending = view.underReview + view.underFinalReview;
  if (view.reviewed === 0) {
    return pending > 0 ? t("compact.pending", { count: pending }) : t("compact.none");
  }
  const facts = [
    t("compact.reviewed", { count: view.reviewed }),
    t("compact.replies", { count: view.answered }),
  ];
  if (view.settled > 0) facts.push(t("report.settled", { count: view.settled }));
  return facts.join(separator);
}

export function useCodeLabels(reference: Reference | null) {
  const t = useTranslations("console");
  const locale = useLocale();
  return {
    type: (code: string): string => {
      if (isKnownClaimType(code)) return t(`claimTypes.${code}`);
      if (code === "unclassified") return t("types.unclassified");
      return lookupName(reference, "claimTypes", code, locale) ?? humanizeCode(code);
    },
    outcome: (code: string): string => {
      if (isKnownOutcome(code)) return t(`outcomes.${code}`);
      return lookupName(reference, "outcomes", code, locale) ?? humanizeCode(code);
    },
    status: (code: string): string =>
      isClaimStatus(code) ? t(`statuses.${code}`) : humanizeCode(code),
  };
}
