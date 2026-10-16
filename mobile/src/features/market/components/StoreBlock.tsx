/**
 * The store behind a product (the website's window head): its name (its page), the verified tick,
 * its level and its numbers (confirmed orders, buyers, reviews), "Suivre" / "Suivie", "Son rapport
 * complet" (`/check?q=<its verified account>`, or its page when it has none) and up to three of its
 * public disputes. Read from its public page; nothing here judges it.
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Card, hitSlopFor, Label, Text, TierChip } from "@/components/ui";
import { asTier } from "@/lib/api";
import { segmentsText, toSegments } from "@/lib/masked-text";
import { useTranslations } from "@/lib/i18n";
import { disputeHref, scanReportHref, storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  followStore,
  getStoreDisputes,
  getStorePage,
  type Product,
  type StoreDispute,
} from "../api";
import { DISPUTES_SHOWN } from "../data";
import { StoreMark, StoreName, VerifiedTick } from "./StoreLine";

/** A text link of the block. */
function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" hitSlop={{ top: 12, bottom: 12 }} onPress={onPress}>
      <Text size={13} weight={700} style={{ textDecorationLine: "underline" }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function StoreBlock({
  product,
  signedIn,
  busyAsk,
  onAsk,
}: {
  product: Product;
  signedIn: boolean;
  busyAsk: boolean;
  /** "Écrire à la boutique". */
  onAsk: () => void;
}) {
  const t = useTranslations("market.window");
  const theme = useTheme();
  const store = product.store;
  const slug = store.slug;
  const [follows, setFollows] = useState<boolean | null>(null);
  const [reportUrl, setReportUrl] = useState<string | null>(null);
  const [disputes, setDisputes] = useState<StoreDispute[] | null>(null);

  useEffect(() => {
    if (!slug) return;
    const c = new AbortController();
    getStorePage(slug, c.signal).then(
      (s) => {
        setFollows(s.viewer.follows);
        setReportUrl(s.verification.accounts[0]?.url ?? null);
      },
      () => undefined,
    );
    getStoreDisputes(slug, DISPUTES_SHOWN, c.signal).then(
      (d) => setDisputes(d.items),
      () => setDisputes([]),
    );
    return () => c.abort();
  }, [slug]);

  const own = product.viewer.is_owner;
  return (
    <Card testID="product-store">
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}>
          <StoreMark name={store.name} size={40} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <StoreName store={store} size={15} testID="window-store" />
              {store.verification_kind ? (
                <VerifiedTick kind={store.verification_kind} size={14} tone="redText" />
              ) : null}
            </View>
            {store.verification_kind ? (
              <Text size={12.5} tone="muted">
                {store.verification_kind === "native" ? t("verifiedHere") : t("verified")}
              </Text>
            ) : null}
          </View>
          {signedIn && !own ? (
            <Button
              testID="window-follow"
              size="sm"
              variant={follows ? "secondary" : "outline"}
              aria-selected={!!follows}
              label={follows ? t("followed") : t("follow")}
              onPress={async () => {
                const next = !follows;
                setFollows(next);
                await followStore(store.profile_id, next).catch(() => setFollows(!next));
              }}
            />
          ) : null}
        </View>
        <View style={{ gap: 6 }}>
          <TierChip tier={asTier(store.tier)} size="sm" />
          <Text size={12.5} tone="muted">
            {t("storeNumbers", {
              orders: store.numbers.orders_confirmed,
              buyers: store.numbers.buyers,
              ratings: store.numbers.ratings_count,
            })}
          </Text>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
          {reportUrl ? (
            <TextLink
              label={t("storeReport")}
              onPress={() => router.push(scanReportHref(reportUrl) as Href)}
            />
          ) : slug ? (
            <TextLink label={t("storePage")} onPress={() => router.push(storeHref(slug) as Href)} />
          ) : null}
          {disputes && disputes.length === 0 ? (
            <Text size={12.5} tone="muted">
              {t("storeNoDisputes")}
            </Text>
          ) : null}
        </View>
        {disputes && disputes.length ? (
          <View testID="window-disputes" style={{ gap: 2 }}>
            <Label>{t("storeDisputes")}</Label>
            {disputes.map((d) => (
              <Pressable
                key={d.case_number}
                accessibilityRole="link"
                onPress={() => router.push(disputeHref(d.case_number) as Href)}
                hitSlop={hitSlopFor(40)}
                style={({ pressed }) => ({
                  minHeight: 40,
                  justifyContent: "center",
                  borderRadius: theme.radii.sm,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Text size={12.5} numberOfLines={1}>
                  <Text face="mono" size={12.5} tone="muted">
                    {d.case_number}
                  </Text>{" "}
                  {d.title.withheld ? "" : segmentsText(toSegments(d.title))}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {signedIn && !own ? (
          <Button
            testID="ask-store"
            variant="outline"
            size="sm"
            icon="chat"
            label={t("askStore")}
            loading={busyAsk}
            onPress={onAsk}
          />
        ) : null}
      </View>
    </Card>
  );
}
