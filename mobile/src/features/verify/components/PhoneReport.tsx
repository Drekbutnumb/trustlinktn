import { router, type Href } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { Button, Card, Icon, OutlineChip, Text, TierChip } from "@/components/ui";
import { asTier, useMe, type PhoneLookup } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { useNoScreenCapture } from "@/lib/no-capture";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  PRIVATE_ROWS,
  agentItems,
  buyerItems,
  countsOf,
  humanize,
  isClaimStatus,
  monthDate,
  ownSides,
  shownRows,
  watermarkOf,
  watermarkText,
  type PrivateItem,
} from "../data";
import { Block, Counts, Mark, TextAction, TileGrid, Watermark } from "./parts";

/**
 * A number's report (private, signed in, logged): counts and the evidence state, never the
 * reporters, never shared. A verified store checking a buyer also gets the buyer report (reviewed
 * claims only: month, type, status, outcome, whether the buyer replied; finished orders) and, for a
 * delivery agent, the agent report — both watermarked with the code of this lookup, repeated over
 * the whole report. The number's owner (`is_self`) sees what is filed about them on every side.
 * Signed out: the sign-in gate. The number never travels in a link. Its action ("Signaler cet
 * acheteur" / "Déposer une réclamation") sits in the screen's footer (`phoneAction`). While a
 * watermarked report is on screen, the phone blocks screenshots and recordings.
 */
export function PhoneReport({ result }: { result: PhoneLookup | null }) {
  const t = useTranslations("verify.phone");
  const lookups = useLookupWords();
  const { me } = useMe();
  // a watermarked private report (a buyer's, a delivery agent's): it never leaves the screen
  useNoScreenCapture(result !== null && !!watermarkOf(result));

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
  const tier = asTier(side.tier);
  const buyer = result.buyer_report;
  const agent = result.delivery_agent_report;
  const watermark = watermarkOf(result);
  const typeName = (code: string) =>
    code === "unclassified" ? t("untyped") : (lookups.type(code) ?? code);
  const types = countsOf(side.by_type).map(([code, n]) => ({
    key: code,
    text: t("countLine", { n, label: typeName(code) }),
  }));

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

      {result.is_self ? <OwnNumber result={result} /> : null}

      <Card>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <TierChip tier={tier} />
            <Text size={13.5} tone="textSoft">
              {t("counts", {
                reviewed: side.reviewed_total,
                under: side.under_review + side.under_final_review,
              })}
            </Text>
          </View>
          <Counts items={types} label={t("typesAria")} testID="phone-types" />
          <Text size={12.5} tone="muted" lineHeight={19}>
            {t("note")}
          </Text>
        </View>
      </Card>

      {buyer ? (
        <PrivateBlock
          k={t("buyerK")}
          testID="buyer-report"
          columns={2}
          tiles={[
            { v: String(buyer.total), l: t("tiles.reviewed"), m: t("tiles.reviewedMeaning") },
            {
              v: buyer.total > 0 ? String(buyer.distinct_stores) : "—",
              l: t("tiles.stores"),
              m: t("tiles.storesMeaning"),
            },
            {
              v: "—",
              month: buyer.items[0]?.month,
              l: t("tiles.lastMonth"),
              m: t("tiles.lastMonthMeaning"),
            },
            {
              v: String(buyer.orders_delivered_confirmed),
              l: t("tiles.finished"),
              m: t("tiles.finishedMeaning", { stores: buyer.stores_delivered }),
            },
          ]}
          summary={`${
            buyer.reported
              ? t("buyerReported", { n: buyer.total, stores: buyer.distinct_stores })
              : t("buyerClean")
          } ${t("buyerOrders", {
            n: buyer.orders_delivered_confirmed,
            stores: buyer.stores_delivered,
          })}`}
          items={buyerItems(buyer)}
          replied={t("rows.buyerReplied")}
          silent={t("rows.buyerSilent")}
          watermark={buyer.watermark}
        />
      ) : null}

      {agent && agent.total > 0 ? (
        <PrivateBlock
          k={t("agentK")}
          testID="agent-report"
          columns={3}
          tiles={[
            { v: String(agent.total), l: t("tiles.reviewed"), m: t("tiles.reviewedMeaning") },
            {
              v: String(agent.distinct_reporters),
              l: t("tiles.sources"),
              m: t("tiles.sourcesMeaning"),
            },
            {
              v: "—",
              month: agent.items[0]?.month,
              l: t("tiles.lastMonth"),
              m: t("tiles.lastMonthMeaning"),
            },
          ]}
          summary={t("agentText", { n: agent.total, sources: agent.distinct_reporters })}
          items={agentItems(agent)}
          replied={t("rows.agentReplied")}
          silent={t("rows.agentSilent")}
          watermark={agent.watermark}
        />
      ) : null}

      <Text size={13} tone="muted" lineHeight={19}>
        {watermark ? t("footerWatermarked") : t("footer")}
      </Text>

      {watermark ? <Watermark text={watermarkText(watermark, me?.nickname)} /> : null}
    </View>
  );
}

/** A watermarked private report (about a buyer, or a delivery agent): tiles, its rows, the code. */
function PrivateBlock({
  k,
  testID,
  tiles,
  columns,
  summary,
  items,
  replied,
  silent,
  watermark,
}: {
  k: string;
  testID: string;
  /** A tile whose `month` is set shows that month ("sept. 2026"). */
  tiles: { v: string; month?: string; l: string; m: string }[];
  columns: number;
  summary: string;
  items: PrivateItem[];
  replied: string;
  silent: string;
  watermark: string;
}) {
  const t = useTranslations("verify.phone");
  const statuses = useTranslations("verify.statuses");
  const lookups = useLookupWords();
  const format = useFormatter();
  const theme = useTheme();
  const [all, setAll] = useState(false);
  const month = (value: string) =>
    format.dateTime(monthDate(value), { month: "short", year: "numeric" });
  const statusName = (code: string) => (isClaimStatus(code) ? statuses(code) : humanize(code));

  return (
    <Block
      k={k}
      testID={testID}
      end={
        <Text size={11.5} tone="faint">
          {t("reviewedOnly")}
        </Text>
      }
    >
      <TileGrid
        columns={columns}
        tiles={tiles.map((tile) => ({
          v: tile.month ? month(tile.month) : tile.v,
          l: tile.l,
          m: tile.m,
        }))}
      />
      <Text size={13.5} tone="textSoft" lineHeight={20}>
        {summary}
      </Text>
      {items.length > 0 ? (
        <View style={{ gap: 6 }}>
          {shownRows(items, all).map((item, i) => (
            <View
              key={i}
              testID="private-row"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                minHeight: 52,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderRadius: theme.radii.md,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text weight={700} size={14}>
                  {item.type === "unclassified"
                    ? t("untyped")
                    : (lookups.type(item.type) ?? item.type)}
                </Text>
                <Text size={12.5} tone="muted">
                  {[
                    statusName(item.status),
                    item.outcome ? (lookups.outcome(item.outcome) ?? item.outcome) : null,
                    item.replied ? replied : silent,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
              <Text face="mono" size={12} tone="faint">
                {month(item.month)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {items.length > PRIVATE_ROWS ? (
        <TextAction
          label={all ? t("rows.less") : t("rows.all", { n: items.length })}
          expanded={all}
          onPress={() => setAll((a) => !a)}
        />
      ) : null}
      <Text face="mono" size={11.5} tone="faint">
        {t("watermark", { code: watermark })}
      </Text>
    </Block>
  );
}

/** The number is the reader's own (`is_self`): what is on file about it, on every side. */
function OwnNumber({ result }: { result: PhoneLookup }) {
  const t = useTranslations("verify.phone.self");
  return (
    <Block k={t("k")} testID="own-number">
      <View>
        {ownSides(result).map(({ key, side }) => (
          <View key={key} style={{ flexDirection: "row", gap: 12, paddingVertical: 6 }}>
            <Text size={13.5} tone="muted" style={{ width: "48%" }}>
              {t(key)}
            </Text>
            <Text size={13.5} style={{ flex: 1 }}>
              {t("counts", {
                reviewed: side.reviewed_total,
                under: side.under_review + side.under_final_review,
              })}
            </Text>
          </View>
        ))}
      </View>
      <Text size={13} tone="textSoft" lineHeight={20}>
        {t("text")}
      </Text>
      <TextAction
        label={`${t("answer")} ›`}
        onPress={() => router.push(ROUTES.disputes as Href)}
        testID="own-number-disputes"
      />
    </Block>
  );
}
