import { View } from "react-native";

import { Divider, Icon, Text } from "@/components/ui";
import { useReference } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";

import { claimStateOf, reportMonth } from "../../logic";
import type { lookupBuyer } from "../../orders/api";

/** The buyer report a verified store gets for a full number (reviewed claims only, logged). */
export type BuyerReport = NonNullable<Awaited<ReturnType<typeof lookupBuyer>>["buyer_report"]>;

/**
 * "Vérifier" inside "Commande hors Marché" (the website's drawer): the buyer report's reviewed
 * claims when there are some, else "nothing reviewed"; then her finished orders, the note that the
 * check is logged, and the copy's watermark. Facts only: never who reported, never a proof, never a
 * dismissed claim (the API leaves them out), never a label.
 */
export function BuyerCheck({ report }: { report: BuyerReport | null }) {
  const t = useTranslations("orders.board.new");
  return (
    <View style={{ gap: 4 }}>
      {report?.reported ? (
        <ReportRows report={report} />
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="check" size={14} tone="green" />
          <Text weight={700} size={13.5} style={{ flex: 1 }}>
            {t("checkClean")}
          </Text>
        </View>
      )}
      {report ? (
        <Text size={12.5} tone="muted" testID="new-order-orders">
          {t("report.orders", {
            n: report.orders_delivered_confirmed,
            stores: report.stores_delivered,
          })}
        </Text>
      ) : null}
      <Text size={12.5} tone="muted">
        {t("checkNote")}
      </Text>
      {report ? (
        <Text face="mono" size={11} tone="faint" testID="new-order-watermark">
          {t("report.watermark", { code: report.watermark })}
        </Text>
      ) : null}
    </View>
  );
}

/** The reviewed claims, newest first (Vérifier's rows): the month, the type, where the claim
 * stands, its outcome, whether the buyer answered. */
function ReportRows({ report }: { report: BuyerReport }) {
  const t = useTranslations("orders.board.new.report");
  const lang = useLocale() as "fr" | "ar" | "en";
  const format = useFormatter();
  const { data: ref } = useReference();
  const typeName = (code: string) =>
    code === "unclassified" ? t("unclassified") : (ref?.names?.claim_types?.[code]?.[lang] ?? code);
  const outcomeName = (code: string) => ref?.names?.claim_outcomes?.[code]?.[lang] ?? code;
  const stateName = (code: string) => {
    const state = claimStateOf(code);
    return state ? t(`status.${state}`) : code;
  };
  return (
    <View style={{ gap: 4 }}>
      <Text weight={700} size={13.5}>
        {t("count", { n: report.total, stores: report.distinct_stores })}
      </Text>
      <View accessibilityLabel={t("aria")} accessibilityRole="list" testID="new-order-report">
        {report.items.map((it, i) => (
          <View key={`${it.month}-${i}`}>
            {i > 0 ? <Divider /> : null}
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "baseline",
                columnGap: 8,
                rowGap: 2,
                paddingVertical: 7,
              }}
              testID="new-order-report-row"
            >
              <Text face="mono" size={11.5} tone="muted">
                {format.dateTime(reportMonth(it.month), { month: "short", year: "numeric" })}
              </Text>
              <Text weight={700} size={13}>
                {typeName(it.type)}
              </Text>
              <Text size={12.5} tone="muted">
                {stateName(it.status)}
                {it.outcome ? ` · ${t("outcome", { name: outcomeName(it.outcome) })}` : ""}
              </Text>
              <Text size={12.5} tone="muted" style={{ marginStart: "auto" }}>
                {it.buyer_replied ? t("replied") : t("notReplied")}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}
