import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { Label, Skeleton, SwitchRow, Text } from "@/components/ui";
import { useAppLocale, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { DESCRIBED_MODES, ZONES_PLAN, type DescribedMode } from "../setup/components/steps/data";
import {
  feeNumber,
  formatFee,
  isPricedPlan,
  parseFeeInput,
  planFees,
  withMode,
  withPlan,
  withZoneFee,
  withZoneServed,
} from "../setup/components/steps/rules";
import { labelOf } from "../setup/data";
import { useStoreSetup } from "../setup/hooks/useStoreSetup";
import { Choice } from "./parts";

const isDescribed = (code: string): code is DescribedMode =>
  (DESCRIBED_MODES as readonly string[]).includes(code);

/**
 * "Modifier les zones et les frais" (website: Livraison › Zones, the set-up's own delivery editor,
 * open question 65): where the store ships from, its delivery modes, the fee plan, and governorate
 * by governorate (served or not, its fee). The same fields as in /setup, saved the same way (the
 * website's `useStoreSetup`: one PUT after each change).
 */
export function ZonesEditor() {
  const setup = useStoreSetup();
  const t = useTranslations("setup.steps.delivery");
  const tEditors = useTranslations("setup.editors");
  const errorsT = useTranslations("errors.codes");
  const locale = useLocale();
  const theme = useTheme();
  const [gridOpen, setGridOpen] = useState<boolean | null>(null);

  if (setup.load.status !== "ready") {
    return (
      <View style={{ gap: 10 }}>
        <Skeleton height={60} />
        <Skeleton height={120} />
      </View>
    );
  }
  const reference = setup.load.reference;
  const delivery = setup.delivery;
  const change = setup.changeDelivery;
  const errors = setup.errors;
  const showGrid =
    (gridOpen ?? delivery.fee_plan === ZONES_PLAN) && delivery.fee_plan === ZONES_PLAN;
  const modeOrder = reference.delivery_modes.map((m) => m.code);
  const feeError = errors.fee_plan ?? errors.flat_fee ?? errors.south_fee;
  const errorText = (code?: string) =>
    code ? (errorsT.has(code as never) ? errorsT(code as never) : code) : null;

  /** The fee plan's words ("7 DT partout"), as the website's `useFeePlanLabel`. */
  const feeLabel = (code: string): string => {
    if (isPricedPlan(code)) {
      const fees = planFees(delivery, reference);
      return t(`plans.${code}`, {
        fee: formatFee(fees.flat, locale),
        south: formatFee(fees.south, locale),
      });
    }
    const plan = reference.fee_plans.find((p) => p.code === code);
    return plan ? labelOf(plan.name, locale) : code;
  };

  const pickPlan = (code: string) => {
    change(withPlan(delivery, code, reference));
    if (code === ZONES_PLAN) setGridOpen(true);
  };

  return (
    <View style={{ gap: 16 }} testID="delivery-editor">
      <View style={{ gap: 8 }}>
        <Label>{t("shipsFrom")}</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {reference.governorates.map((gov) => (
            <Choice
              key={gov.code}
              label={labelOf(gov.name, locale)}
              on={delivery.ships_from === gov.code}
              onPress={() => change({ ...delivery, ships_from: gov.code })}
            />
          ))}
        </View>
        <FieldError text={errorText(errors.ships_from)} />
      </View>

      <View>
        {reference.delivery_modes.map((mode) => {
          const on = delivery.modes.includes(mode.code);
          return (
            <View key={mode.code} style={{ borderTopWidth: 1, borderTopColor: theme.colors.line2 }}>
              <SwitchRow
                label={labelOf(mode.name, locale)}
                hint={isDescribed(mode.code) ? t(`modes.${mode.code}.sub`) : undefined}
                value={on}
                onChange={(v) => change(withMode(delivery, mode.code, v, modeOrder))}
              />
            </View>
          );
        })}
        <FieldError text={errorText(errors.modes)} />
      </View>

      <View style={{ gap: 8 }}>
        <Label>{t("fees")}</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {reference.fee_plans.map((plan) => (
            <Choice
              key={plan.code}
              label={feeLabel(plan.code)}
              on={delivery.fee_plan === plan.code}
              onPress={() => pickPlan(plan.code)}
            />
          ))}
        </View>
        <FieldError text={errorText(feeError)} />
        <Pressable
          accessibilityRole="button"
          aria-expanded={showGrid}
          onPress={() => {
            if (delivery.fee_plan !== ZONES_PLAN) pickPlan(ZONES_PLAN);
            else setGridOpen(!showGrid);
          }}
          style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
          testID="zones-toggle"
        >
          <Text weight={700} size={14} style={{ textDecorationLine: "underline" }}>
            {t("perGovernorate")}
          </Text>
        </Pressable>
      </View>

      {showGrid ? (
        <View testID="zones-grid">
          {reference.governorates.map((gov) => {
            const zone = delivery.zones.find((z) => z.governorate === gov.code);
            const served = zone?.served ?? false;
            const name = labelOf(gov.name, locale);
            return (
              <View
                key={gov.code}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.line2,
                }}
              >
                <View style={{ flex: 1 }}>
                  <SwitchRow
                    label={name}
                    value={served}
                    onChange={(v) => change(withZoneServed(delivery, gov.code, v, reference))}
                  />
                </View>
                <FeeInput
                  value={feeNumber(zone?.fee)}
                  disabled={!served}
                  label={t("zoneFee", { name })}
                  locale={locale}
                  onCommit={(fee) => change(withZoneFee(delivery, gov.code, fee))}
                />
                <Text size={12} tone="faint">
                  {t("currency")}
                </Text>
              </View>
            );
          })}
          <FieldError text={errorText(errors.zones)} />
        </View>
      ) : null}

      {setup.saving !== "idle" ? (
        <Text
          size={13}
          tone={setup.saving === "error" ? "redText" : "muted"}
          accessibilityLiveRegion="polite"
        >
          {tEditors(setup.saving)}
        </Text>
      ) : null}
    </View>
  );
}

function FieldError({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <Text size={12.5} tone="redText" accessibilityRole="alert">
      {text}
    </Text>
  );
}

/**
 * A fee kept while it is typed and saved when the field is left (or on "OK"); a field left empty
 * or with something that is not a price goes back to the last fee (website ZonesGrid).
 */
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
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const shown = value === null ? "" : formatFee(value, locale);
  const [text, setText] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (shown !== seen) {
    setSeen(shown);
    setText(shown);
  }
  const commit = () => {
    const fee = parseFeeInput(text);
    if (fee === null) {
      setText(shown);
      return;
    }
    if (fee !== value) onCommit(fee);
  };
  return (
    <TextInput
      value={text}
      editable={!disabled}
      accessibilityLabel={label}
      keyboardType="decimal-pad"
      returnKeyType="done"
      onChangeText={setText}
      onBlur={commit}
      onSubmitEditing={commit}
      selectionColor={theme.colors.red}
      style={{
        width: 64,
        height: 40,
        paddingHorizontal: 8,
        borderRadius: theme.radii.sm,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.input,
        color: theme.colors.text,
        fontFamily: fontFamily("mono", 700, rtl),
        fontSize: 14,
        textAlign: "right",
        writingDirection: "ltr",
        opacity: disabled ? 0.45 : 1,
      }}
    />
  );
}
