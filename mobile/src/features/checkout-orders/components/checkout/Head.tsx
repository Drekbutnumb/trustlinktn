import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Button, Chip, Icon, Sheet, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import type { BasketGroup } from "../../checkout/api";
import { StoreLine } from "../extras";
import { warnBox } from "./types";

export function CheckoutBelow({
  group,
  tier,
  placed,
}: {
  group: BasketGroup;
  tier: string | null;
  placed: boolean;
}) {
  const t = useTranslations("checkout");
  const tApp = useTranslations("app.checkoutOrders");
  const theme = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text size={13.5} tone="muted">
        {placed ? t("thanksSub") : tApp("sub")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <View
          testID="checkout-store"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            maxWidth: "100%",
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            backgroundColor: theme.colors.panel2,
            borderRadius: theme.radii.sm,
            paddingHorizontal: 9,
            paddingVertical: 4,
          }}
        >
          <Icon name="store" size={13} tone="text" />
          <StoreLine store={group.store} tier={tier} size={12.5} />
        </View>
        <Chip label={t("payAtDelivery")} icon="deal" />
      </View>
    </View>
  );
}

export function Blocked({ group, off }: { group: BasketGroup; off: boolean }) {
  const t = useTranslations("checkout");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  if (off)
    return (
      <View testID="checkout-store-off" style={warnBox(theme)}>
        <Text weight={700} tone="warnText">
          {errors(group.blocked as "store_paused")}
        </Text>
      </View>
    );
  return (
    <View testID="checkout-blocked" style={[warnBox(theme), { gap: 6 }]}>
      <Text weight={700} tone="warnText">
        {t("firstOrder.title")}
      </Text>
      <Text size={13.5}>{t("firstOrder.text")}</Text>
      <Button
        variant="ghost"
        size="sm"
        label={t("firstOrder.link")}
        iconEnd="chevronRight"
        onPress={() => router.replace(ROUTES.orders as Href)}
        style={{ paddingHorizontal: 0 }}
      />
    </View>
  );
}

export function LeaveSheet({
  open,
  onStay,
  onLeave,
}: {
  open: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  const t = useTranslations("checkout");
  return (
    <Sheet
      open={open}
      onClose={onStay}
      title={t("leave.title")}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            variant="secondary"
            label={t("leave.throw")}
            style={{ flex: 1 }}
            block
            onPress={() => {
              onStay();
              onLeave();
            }}
          />
          <Button label={t("leave.stay")} style={{ flex: 1 }} block onPress={onStay} />
        </View>
      }
    >
      <Text tone="muted">{t("leave.text")}</Text>
    </Sheet>
  );
}
