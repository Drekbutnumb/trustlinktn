import { Linking, View } from "react-native";

import { Button, Icon, Input, Kicker, OptionRow, Pill, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import type { StoreShop } from "../../checkout/api";
import { NOTE_CHOICES } from "../../checkout/data";
import type { TextField } from "../../checkout/flow";
import { NOTE_MAX } from "../../data";
import { modeKey, modeUsable } from "../../logic";
import type { Names } from "../../refs";
import { ShopHours } from "../extras";
import { SelectField } from "../parts";
import { box, type CheckoutCtx } from "./types";

export function DeliveryStep({
  c,
  shop,
  onGovOpen,
}: {
  c: CheckoutCtx;
  shop: StoreShop | null;
  onGovOpen: () => void;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const theme = useTheme();
  const { form, dispatch, view, name, group, basket, govName } = c;
  const { modes, mode } = view;
  const gov = form.governorate;
  const text = (field: TextField) => (value: string) => dispatch({ type: "text", field, value });
  return (
    <View style={{ gap: 12 }}>
      <Kicker header tone="muted">
        {t("how")}
      </Kicker>
      <View accessibilityRole="radiogroup" accessibilityLabel={t("how")} style={{ gap: 8 }}>
        {modes.map((m) => {
          const usable = modeUsable(m, gov);
          return (
            <OptionRow
              key={m.code}
              testID={`mode-${m.code}`}
              icon={m.code === "pickup" ? "storefront" : m.code === "own" ? "van" : "truck"}
              label={t(`modes.${modeKey(m.code)}.title`)}
              hint={usable ? t(`modes.${modeKey(m.code)}.text`) : t("notDelivered")}
              selected={mode === m.code}
              disabled={!usable}
              onPress={() => dispatch({ type: "mode", code: m.code })}
              end={
                m.fee !== null ? (
                  <Text face="mono" weight={700} size={13}>
                    {formatDinars(m.fee, locale)} {t("dt")}
                  </Text>
                ) : null
              }
            />
          );
        })}
      </View>
      {mode !== "pickup" ? (
        <>
          <Kicker header tone="muted">
            {t("where")}
          </Kicker>
          <SelectField
            testID="checkout-governorate"
            label={t("governorate")}
            value={govName}
            placeholder={t("governorate")}
            onPress={onGovOpen}
          />
          <Input
            testID="checkout-city"
            label={t("city")}
            value={form.city}
            onChangeText={text("city")}
            autoComplete="postal-address-locality"
            textContentType="addressCity"
          />
          <Input
            testID="checkout-address"
            label={t("address")}
            value={form.address}
            onChangeText={text("address")}
            autoComplete="street-address"
            textContentType="fullStreetAddress"
          />
        </>
      ) : (
        <View
          testID="checkout-pickup"
          style={[box(theme), { flexDirection: "row", alignItems: "flex-start", gap: 10 }]}
        >
          <View style={{ paddingTop: 2 }}>
            <Icon name="mapPin" size={16} tone="muted" />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text weight={700} size={13.5}>
              {shop?.address
                ? t("pickup.at", {
                    address: [
                      shop.address,
                      shop.governorate
                        ? name(shop.governorate.name as Names, shop.governorate.code)
                        : "",
                    ]
                      .filter(Boolean)
                      .join(", "),
                  })
                : t("pickup.atShop", { store: group.store.name })}
            </Text>
            <ShopHours hours={shop?.hours ?? null} />
            <Text size={13}>{t("pickup.ready")}</Text>
            {shop?.maps_url ? (
              <Button
                testID="checkout-pickup-map"
                variant="ghost"
                size="sm"
                icon="mapPin"
                label={t("pickup.map")}
                onPress={() => void Linking.openURL(shop.maps_url!)}
                style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
              />
            ) : null}
          </View>
        </View>
      )}
      <Kicker header tone="muted">
        {t("forWhom")}
      </Kicker>
      <Input
        testID="checkout-recipient"
        label={mode === "pickup" ? t("pickup.recipient") : t("recipient")}
        value={form.recipient}
        onChangeText={text("recipient")}
        autoComplete="name"
        textContentType="name"
      />
      <Input
        label={t("phone2")}
        value={form.phone2}
        onChangeText={text("phone2")}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
      />
      {basket?.phone_masked ? (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
          <Icon name="check" size={13} tone="green" />
          <Text size={12.5} tone="textSoft" style={{ flex: 1 }}>
            {t("phoneGoes", { phone: basket.phone_masked })}
          </Text>
        </View>
      ) : null}
      <Kicker header tone="muted">
        {t("noteK")}
      </Kicker>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {NOTE_CHOICES.map((k) => (
          <Pill
            size="lg"
            key={k}
            label={t(`notes.${k}`)}
            on={form.note === t(`notes.${k}`)}
            onPress={() => text("note")(t(`notes.${k}`))}
          />
        ))}
      </View>
      <Input
        value={form.note}
        onChangeText={text("note")}
        placeholder={t("notePh")}
        accessibilityLabel={t("noteK")}
        maxLength={NOTE_MAX}
        multiline
      />
    </View>
  );
}
