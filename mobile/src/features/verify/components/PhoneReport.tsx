import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Button, Card, Divider, Icon, OutlineChip, Text, TierChip } from "@/components/ui";
import { asTier, type PhoneLookup } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";

import { Mark } from "./parts";

/**
 * A number's report (private, signed in, watermarked and logged): counts and the evidence state
 * only, never a list, never the reporters, never shared. A verified store checking a buyer also
 * gets the buyer report. Signed out: the sign-in gate. The number never travels in a link.
 */
export function PhoneReport({ result }: { result: PhoneLookup | null }) {
  const t = useTranslations("verify.phone");

  if (!result) {
    return (
      <Card testID="phone-gate">
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Icon name="padlock" size={18} tone="muted" strokeWidth={2.2} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text weight={700} size={15}>
              {t("gateTitle")}
            </Text>
            <Text size={13.5} tone="textSoft" lineHeight={20}>
              {t("gateText")}
            </Text>
            <Button
              label={t("signIn")}
              style={{ marginTop: 6 }}
              onPress={() =>
                router.push({ pathname: ROUTES.signIn, params: { next: ROUTES.check } } as Href)
              }
            />
          </View>
        </View>
      </Card>
    );
  }

  const side = result.claims_by_buyers;
  const buyer = result.buyer_report;
  return (
    <View style={{ gap: 14 }} testID="phone-report">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Mark icon="phone" />
        <View style={{ flex: 1, gap: 6 }}>
          <Text face="mono" weight={700} size={20} accessibilityRole="header">
            {result.display}
          </Text>
          <OutlineChip size="lg" label={t("private")} icon="padlock" />
        </View>
      </View>
      <Card>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <TierChip tier={asTier(side.tier)} />
            <Text size={13.5} tone="textSoft">
              {t("counts", {
                reviewed: side.reviewed_total,
                under: side.under_review + side.under_final_review,
              })}
            </Text>
          </View>
          {buyer ? (
            <>
              <Divider />
              <View style={{ gap: 4 }}>
                <Text weight={700} size={13.5}>
                  {t("buyerK")}
                </Text>
                <Text size={13.5} tone="textSoft" lineHeight={20}>
                  {`${
                    buyer.reported
                      ? t("buyerReported", { n: buyer.total, stores: buyer.distinct_stores })
                      : t("buyerClean")
                  } ${t("buyerOrders", { n: buyer.orders_delivered_confirmed, stores: buyer.stores_delivered })}`}
                </Text>
                <Text face="mono" size={11.5} tone="faint" style={{ marginTop: 4 }}>
                  {t("watermark", { code: buyer.watermark })}
                </Text>
              </View>
            </>
          ) : null}
          <Text size={12.5} tone="muted" lineHeight={19}>
            {t("note")}
          </Text>
        </View>
      </Card>
    </View>
  );
}
