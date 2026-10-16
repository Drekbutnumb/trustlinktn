/**
 * Step 2, "La livraison" (website steps/DeliveryStep.tsx + ZonesGrid.tsx, drawing `sp.is2`): from
 * which governorate (the small dot map of the 24 beside a picker that opens them in a sheet), the
 * delivery modes (switches), the fee plan ("7 DT partout", "7 DT, 9 DT au Sud", "Je règle par
 * gouvernorat") and "Régler gouvernorat par gouvernorat", which opens the 24 in a sheet with a
 * switch and a fee each. Done (server) = one mode at least and a fee plan with its fees.
 */
import { useState } from "react";
import { Pressable, Switch, TextInput, View } from "react-native";

import { Button, Kicker, Pill, Sheet, SwitchRow, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { feePlanLabel } from "../../logic";
import { DESCRIBED_MODES, ZONES_PLAN, type DescribedMode } from "../../web/components/steps/data";
import {
  dotLook,
  dotPosition,
  feeNumber,
  formatFee,
  parseFeeInput,
  withMode,
  withPlan,
  withZoneFee,
  withZoneServed,
} from "../../web/components/steps/rules";
import type { SetupCardProps } from "../../web/components/steps/types";
import { labelOf } from "../../web/data";
import { FieldError, GovernorateSheet, PickerField, useTint } from "../parts";
import { useSummaryWords } from "./words";

function isDescribedMode(code: string): code is DescribedMode {
  return (DESCRIBED_MODES as readonly string[]).includes(code);
}

/** The small map's size (drawing `.map`: 104 x 150). */
const MAP_W = 96;
const MAP_H = 138;

export function DeliveryStep(props: SetupCardProps) {
  const { reference, delivery, onDeliveryChange, errors } = props;
  const t = useTheme();
  const tint = useTint();
  const tr = useTranslations("setup.steps.delivery");
  const ta = useTranslations("app.setup");
  const locale = useLocale();
  const words = useSummaryWords();
  const [fromOpen, setFromOpen] = useState(false);
  const [zonesOpen, setZonesOpen] = useState(false);
  const modeOrder = reference.delivery_modes.map((mode) => mode.code);
  const feeError = errors.fee_plan ?? errors.flat_fee ?? errors.south_fee;
  const from = reference.governorates.find((gov) => gov.code === delivery.ships_from);

  function pickPlan(code: string) {
    onDeliveryChange(withPlan(delivery, code, reference));
    if (code === ZONES_PLAN) setZonesOpen(true);
  }

  return (
    <View style={{ gap: 14 }} testID="delivery-step">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID="dot-map"
          style={{
            width: MAP_W,
            height: MAP_H,
            borderRadius: t.radii.strip,
            borderWidth: 1,
            borderColor: t.colors.line,
            backgroundColor: t.colors.input,
            direction: "ltr",
          }}
        >
          {reference.governorates.map((gov) => {
            const p = dotPosition(gov.lat, gov.lng);
            const look = dotLook(gov.code, delivery);
            const size = look === "from" ? 11 : 5;
            return (
              <View
                key={gov.code}
                style={{
                  position: "absolute",
                  left: (p.left / 100) * MAP_W - size / 2,
                  top: (p.top / 100) * MAP_H - size / 2,
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  backgroundColor:
                    look === "from"
                      ? t.colors.text
                      : look === "served"
                        ? tint.stx
                        : t.colors.lineHi,
                  zIndex: look === "from" ? 1 : 0,
                }}
              />
            );
          })}
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <PickerField
            testID="ships-from"
            label={tr("shipsFrom")}
            value={from ? labelOf(from.name, locale) : ""}
            placeholder={ta("pick")}
            accessibilityLabel={tr("shipsFrom")}
            onPress={() => setFromOpen(true)}
          />
          <FieldError code={errors.ships_from} />
        </View>
      </View>
      <GovernorateSheet
        open={fromOpen}
        title={ta("pickGovernorate")}
        reference={reference}
        value={delivery.ships_from ?? null}
        onPick={(code) => onDeliveryChange({ ...delivery, ships_from: code })}
        onClose={() => setFromOpen(false)}
      />

      <View testID="modes">
        {reference.delivery_modes.map((mode, i) => (
          <View
            key={mode.code}
            style={{ borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.colors.line2 }}
          >
            <SwitchRow
              label={labelOf(mode.name, locale)}
              hint={isDescribedMode(mode.code) ? tr(`modes.${mode.code}.sub`) : undefined}
              value={delivery.modes.includes(mode.code)}
              onChange={(on) => onDeliveryChange(withMode(delivery, mode.code, on, modeOrder))}
            />
          </View>
        ))}
        <FieldError code={errors.modes} />
      </View>

      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        <Kicker>{tr("fees")}</Kicker>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
          {reference.fee_plans.map((plan) => (
            <Pill
              role="checkbox"
              key={plan.code}
              testID={`plan-${plan.code}`}
              label={feePlanLabel(plan.code, delivery, reference, locale, words)}
              on={delivery.fee_plan === plan.code}
              onPress={() => pickPlan(plan.code)}
            />
          ))}
        </View>
        <FieldError code={feeError} />
        <Button
          testID="zones-toggle"
          variant="ghost"
          size="sm"
          iconEnd="chevronRight"
          label={tr("perGovernorate")}
          style={{ marginStart: -10 }}
          onPress={() => {
            if (delivery.fee_plan !== ZONES_PLAN) pickPlan(ZONES_PLAN);
            else setZonesOpen(true);
          }}
        />
        <FieldError code={errors.zones} />
      </View>

      <ZonesSheet {...props} open={zonesOpen} onClose={() => setZonesOpen(false)} />
    </View>
  );
}

/* ---------------------------------------------------------------- the 24, one by one */

/**
 * "Régler gouvernorat par gouvernorat": each governorate with its switch (served or not) and its
 * fee in DT. A fee goes up when the field is left (or on "OK"); a field left empty or with
 * something that is not a price goes back to the last fee (server `fee_required`).
 */
function ZonesSheet({
  reference,
  delivery,
  onDeliveryChange,
  open,
  onClose,
}: SetupCardProps & { open: boolean; onClose: () => void }) {
  const t = useTheme();
  const tr = useTranslations("setup.steps.delivery");
  const ta = useTranslations("app.setup");
  const locale = useLocale();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={tr("perGovernorate")}
      testID="zones-sheet"
      footer={<Button block size="lg" label={ta("done")} onPress={onClose} />}
    >
      <View>
        {reference.governorates.map((gov, i) => {
          const zone = delivery.zones.find((item) => item.governorate === gov.code);
          const served = zone?.served ?? false;
          const name = labelOf(gov.name, locale);
          return (
            <View
              key={gov.code}
              testID={`zone-${gov.code}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                minHeight: 52,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: t.colors.line2,
              }}
            >
              <Switch
                value={served}
                onValueChange={() =>
                  onDeliveryChange(withZoneServed(delivery, gov.code, !served, reference))
                }
                trackColor={{ false: t.colors.line, true: t.colors.red }}
                thumbColor={t.colors.text}
                accessibilityLabel={name}
                {...({ activeThumbColor: t.colors.text } as object)}
              />
              <Pressable
                style={{ flex: 1 }}
                onPress={() =>
                  onDeliveryChange(withZoneServed(delivery, gov.code, !served, reference))
                }
              >
                <Text weight={700} size={14} tone={served ? "text" : "faint"} numberOfLines={1}>
                  {name}
                </Text>
              </Pressable>
              <FeeInput
                value={feeNumber(zone?.fee)}
                disabled={!served}
                label={tr("zoneFee", { name })}
                locale={locale}
                onCommit={(fee) => onDeliveryChange(withZoneFee(delivery, gov.code, fee))}
              />
              <Text size={11.5} tone="faint">
                {tr("currency")}
              </Text>
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

function FeeInput({
  value,
  disabled,
  label,
  locale,
  onCommit,
}: {
  value: number | null;
  disabled: boolean;
  label: string;
  locale: string;
  onCommit: (fee: number) => void;
}) {
  const t = useTheme();
  const shown = value === null ? "" : formatFee(value, locale);
  const [text, setText] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (shown !== seen) {
    setSeen(shown);
    setText(shown);
  }

  function commit() {
    const fee = parseFeeInput(text);
    if (fee === null) {
      setText(shown);
      return;
    }
    if (fee !== value) onCommit(fee);
  }

  return (
    <TextInput
      value={text}
      editable={!disabled}
      accessibilityLabel={label}
      keyboardType="decimal-pad"
      inputMode="decimal"
      returnKeyType="done"
      onChangeText={setText}
      onBlur={commit}
      onSubmitEditing={commit}
      selectionColor={t.colors.red}
      style={{
        width: 64,
        height: 40,
        paddingHorizontal: 8,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        backgroundColor: t.colors.input,
        color: t.colors.text,
        textAlign: "right",
        fontFamily: fontFamily("mono", 700, false),
        fontSize: 14,
        opacity: disabled ? 0.45 : 1,
      }}
    />
  );
}
