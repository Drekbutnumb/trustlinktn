import { View } from "react-native";

import { PriceTag } from "@/components/brand";
import { Card, Kicker, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import { Dot } from "../parts";
import { FactRow } from "./bits";
import type { OrderDeps } from "./types";

export function StatusLine({ deps, statusName }: { deps: OrderDeps; statusName: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <Text face="mono" size={13} tone="faint">
        {deps.o.reference}
      </Text>
      <View
        testID="order-status"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          height: 28,
          paddingHorizontal: 9,
          borderRadius: theme.radii.sm,
          borderWidth: 1,
          borderColor: theme.colors.line,
        }}
      >
        <Dot color={theme.colors[deps.view.dot]} />
        <Text size={12.5} weight={700}>
          {statusName}
        </Text>
      </View>
    </View>
  );
}

export function HowItWent({ deps }: { deps: OrderDeps }) {
  const t = useTranslations("orders");
  const { o, view } = deps;
  if (!o.how_it_went || !(view.like.received || o.how_it_went.shown)) return null;
  return (
    <Card testID="how-it-went" style={{ gap: 4 }}>
      <Kicker header tone="muted">
        {t("went.k")}
      </Kicker>
      {o.how_it_went.shown ? (
        <Text size={13.5}>
          {t("went.both", {
            mine: t(o.how_it_went.mine ? "went.yes" : "went.no"),
            theirs: t(o.how_it_went.theirs ? "went.yes" : "went.no"),
          })}
        </Text>
      ) : (
        <Text size={13} tone="muted">
          {t("went.waiting")}
        </Text>
      )}
    </Card>
  );
}

export function CashCard({
  deps,
  store,
  total,
}: {
  deps: OrderDeps;
  store: boolean;
  total: string;
}) {
  const t = useTranslations("orders");
  const locale = useLocale();
  const { o, view } = deps;
  return (
    <Card accent="red" style={{ gap: 8 }}>
      <Kicker header tone="redText">
        {t(store ? "one.toCollect" : "toCourier")}
      </Kicker>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <PriceTag amount={total} unit={t("dt")} />
        <Text size={12.5} tone="muted" style={{ flex: 1 }}>
          {t("one.atDelivery")}
        </Text>
      </View>
      <FactRow k={t(view.oneProduct ? "one.product" : "one.products")} mono>
        {formatDinars(view.subtotal, locale)} {t("dt")}
      </FactRow>
      <FactRow k={t("one.delivery")} last mono>
        {formatDinars(o.fee ?? 0, locale)} {t("dt")}
      </FactRow>
      <Text size={12} tone="faint">
        {t("one.noMoneyHere")}
      </Text>
    </Card>
  );
}
