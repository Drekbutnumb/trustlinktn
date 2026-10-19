import { router, type Href } from "expo-router";
import { View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Card, Icon, IconButton, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { productHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { DayStub, Timeline } from "../parts";
import type { OrderDeps } from "./types";

export function OrderHero({
  deps,
  store,
  heading,
  total,
  statusName,
  buyerName,
  buyerProfile,
  tierLabel,
  onCopy,
  onFixTracking,
}: {
  deps: OrderDeps;
  store: boolean;
  heading: string;
  total: string;
  statusName: string;
  buyerName: string;
  buyerProfile: string | null;
  tierLabel: string | null;
  onCopy: (value: string) => void;
  onFixTracking: () => void;
}) {
  const t = useTranslations("orders");
  const tApp = useTranslations("app.checkoutOrders");
  const format = useFormatter();
  const theme = useTheme();
  const { o, view } = deps;
  const lines = o.lines ?? [];
  const { stub } = view;
  return (
    <Card padded={false} style={{ borderRadius: theme.radii.xl }}>
      <View style={{ flexDirection: "row", gap: 14, padding: 16 }}>
        <ProductPhoto
          url={lines[0]?.photo?.thumb_url}
          seed={o.id}
          category={null}
          size={76}
          radius={theme.radii.tile}
        />
        <View style={{ flex: 1, gap: 4 }}>
          <Text face="display" weight={700} size={21} lineHeight={25}>
            {heading}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {lines.map((l, i) => (
              <Text key={l.id ?? i} size={13.5} tone="muted">
                {i > 0 ? " · " : ""}
                {l.product_id ? (
                  <Text
                    size={13.5}
                    tone="muted"
                    accessibilityRole="link"
                    onPress={() => router.push(productHref(l.product_id!) as Href)}
                    style={{ textDecorationLine: "underline" }}
                  >
                    {`${l.quantity} × ${l.name}`}
                  </Text>
                ) : (
                  `${l.quantity} × ${l.name}`
                )}
              </Text>
            ))}
          </View>
          <Text size={13} tone="muted" numberOfLines={1}>
            {store && buyerProfile ? (
              <Text
                size={13}
                weight={700}
                accessibilityRole="link"
                onPress={() => router.push(buyerProfile as Href)}
                style={{ textDecorationLine: "underline" }}
              >
                @{o.buyer?.nickname}
              </Text>
            ) : (
              <Text size={13} weight={700}>
                {store ? buyerName : o.store?.name}
              </Text>
            )}
            {!store && tierLabel ? ` · ${tierLabel}` : ""}
          </Text>
        </View>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          marginHorizontal: 16,
          paddingVertical: 12,
          borderTopWidth: 1.5,
          borderStyle: "dashed",
          borderTopColor: theme.colors.lineHi,
        }}
      >
        <DayStub iso={stub.iso} label={t(`stub.${stub.label}`)} tone={stub.tone} big />
        <View style={{ flex: 1, alignItems: "flex-end", gap: 4 }}>
          <Text caps size={10} tone="muted">
            {t(store ? "one.toCollect" : "toCourier")}
          </Text>
          <PriceTag amount={total} unit={t("dt")} style={{ alignSelf: "flex-end" }} />
        </View>
      </View>
      <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14 }}>
        <Timeline order={view.like} times={view.times} due={o.expected_on} />
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingStart: 16,
          paddingEnd: 8,
          paddingVertical: 10,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
        }}
      >
        <Icon name="truck" size={17} tone="muted" />
        <View style={{ flex: 1 }}>
          {o.tracking_number ? (
            <>
              <Text weight={700} size={13.5} numberOfLines={1}>
                {statusName}
              </Text>
              <Text size={12} tone="muted">
                {o.delivery_company ? `${o.delivery_company} · ` : ""}
                <Text face="mono" size={12} tone="muted">
                  {t("one.trackNo", { n: o.tracking_number })}
                </Text>
                {o.last_event?.at
                  ? ` · ${format.dateTime(new Date(o.last_event.at), {
                      weekday: "short",
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`
                  : ""}
                {` · ${t("one.trackBy")}`}
              </Text>
            </>
          ) : (
            <>
              <Text weight={700} size={13.5}>
                {t("one.noTrackingK")}
              </Text>
              <Text size={12} tone="muted">
                {t("one.noTracking")}
              </Text>
            </>
          )}
        </View>
        {o.tracking_number ? (
          <IconButton
            iconSize={17}
            tone="muted"
            icon="copy"
            label={tApp("copy")}
            onPress={() => onCopy(o.tracking_number!)}
          />
        ) : null}
      </View>
      {store && o.status === "shipped" ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
          <Button
            testID="tracking-fix"
            variant="ghost"
            size="sm"
            icon="pencil"
            label={t("one.fixTracking.open")}
            onPress={onFixTracking}
            style={{ paddingHorizontal: 0 }}
          />
        </View>
      ) : null}
    </Card>
  );
}
