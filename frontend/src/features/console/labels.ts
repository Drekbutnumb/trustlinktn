/**
 * The words of the report, in one place: tier sentences, tile labels, the labels of backend
 * codes (claim types, outcomes, statuses) and the store's response record as the desktop
 * report, the phone card and the WhatsApp share text say it. Components render what these
 * return; the numbers come from `view.ts` / `data.ts`.
 *
 * Facts only (api map 2.7): a reply count never stands alone when the API also says a claim
 * was settled by agreement, and nothing is counted "out of 0".
 */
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

/**
 * The sentence next to the level chip (`{count}` only where the tier text has
 * one). `count` is what `SideOut` gives: claims (`reviewed_total`, `under_review`,
 * `under_final_review`), never reporters. The backend derives `single_report` /
 * `multiple_reports` / `corroborated` from independent reporter groups it does
 * not return, so the texts state the claim count and name the reporter fact in
 * words ("une seule source", "de sources indépendantes").
 */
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

/**
 * The text under a tile's number. The replies tile says the whole response record: with
 * nothing reviewed it counts reviewed reports ("0 signalement examiné", there is nothing to
 * answer yet), and a claim settled by agreement is named next to the replies ("réponses de la
 * boutique · 1 réglé à l'amiable") so a store that refunded never reads as silent.
 */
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

/**
 * The facts of the WhatsApp share text: the four tiles, in the tiles' order (one list:
 * `REPORT_TILES`). A fact with nothing to be measured against is left out (no "0/0 réponses",
 * no "0/0 photos"); settled claims follow the replies.
 */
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

/**
 * The one-line facts of the phone card (drawing: "3 indépendants · 0 réponse"): the reports
 * known, then the replies and the claims settled by agreement, joined with the common
 * separator. The drawing's "indépendants" is not printed: `SideOut` counts claims
 * (`reviewed_total`, `under_review`, `under_final_review`), never independent reporters, so
 * the line counts claims and the chip carries the tier (same rule as `tierText`). Replies are
 * counted on reviewed reports only: with none reviewed the line stops at the reports.
 */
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

/**
 * Labels of backend codes. Codes are lookup-table rows (admins add more): the report's own words
 * for the codes it phrases, else the name the database gives in the page's locale (`GET
 * /reference` names, src/lib/lookups), then the code itself.
 */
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
