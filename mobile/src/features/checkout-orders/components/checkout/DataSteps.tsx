import { View } from "react-native";

import { PriceTag } from "@/components/brand";
import { Icon, Kicker, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import { NEVER_SEES, RULES, SEES } from "../../checkout/data";
import { modeKey } from "../../logic";
import { CheckRow } from "../parts";
import { box, type CheckoutCtx } from "./types";

export function DataStep({ c }: { c: CheckoutCtx }) {
  const t = useTranslations("checkout");
  const theme = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <View style={box(theme)}>
        <Kicker header tone="green">
          {t("sees.k")}
        </Kicker>
        {SEES.map((k) => (
          <View key={k} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <Icon name="check" size={13} tone="green" />
            <Text size={13} style={{ flex: 1 }}>
              <Text size={13} weight={700}>
                {t(`sees.${k}.b`)}
              </Text>{" "}
              <Text size={13} tone="muted">
                {t(`sees.${k}.text`)}
              </Text>
            </Text>
          </View>
        ))}
      </View>
      <View style={box(theme)}>
        <Kicker header tone="muted">
          {t("never.k")}
        </Kicker>
        {NEVER_SEES.map((k) => (
          <View key={k} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <Icon name="close" size={13} tone="muted" />
            <Text size={13} tone="muted" style={{ flex: 1 }}>
              {t(`never.${k}`)}
            </Text>
          </View>
        ))}
      </View>
      <Text size={12.5} tone="muted">
        {t("dataNote")}
      </Text>
      <CheckRow
        testID="checkout-consent"
        checked={c.form.consent}
        onChange={(on) => c.dispatch({ type: "consent", on })}
        label={t("consent", { store: c.group.store.name })}
      />
    </View>
  );
}

export function ConfirmStep({ c, totalText }: { c: CheckoutCtx; totalText: string }) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const theme = useTheme();
  const { form, view, group, basket, dayWord, summaryOf } = c;
  const { mode, fee } = view;
  return (
    <View style={{ gap: 12 }}>
      <View style={[box(theme), { gap: 6 }]}>
        {(
          [
            ["recap.products", summaryOf("product")],
            [
              "recap.delivery",
              `${mode ? t(`modes.${modeKey(mode)}.title`) : "—"}${fee !== null ? ` · ${formatDinars(fee, locale)} ${t("dt")}` : ""}`,
            ],
            ["recap.arrives", dayWord],
            ["recap.at", [form.recipient, form.city].filter(Boolean).join(" · ")],
          ] as const
        ).map(([k, v]) => (
          <View key={k} style={{ flexDirection: "row", gap: 10 }}>
            <Text size={13} tone="muted" style={{ flex: 1 }}>
              {t(k)}
            </Text>
            <Text size={13} weight={700} style={{ flexShrink: 1 }}>
              {v}
            </Text>
          </View>
        ))}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 6 }}>
          <Text size={13} weight={700} style={{ flex: 1 }}>
            {t("recap.toCourier")}
          </Text>
          <PriceTag amount={totalText} unit={t("dt")} size="sm" />
        </View>
      </View>
      <View style={{ gap: 8 }}>
        {RULES.map((k) => (
          <View key={k} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <Icon name="check" size={13} tone="muted" />
            <Text size={13} style={{ flex: 1 }}>
              <Text size={13} weight={700}>
                {t(`rules.${k}.b`, { store: group.store.name })}
              </Text>{" "}
              <Text size={13} tone="muted">
                {t(`rules.${k}.text`, { store: group.store.name })}
              </Text>
            </Text>
          </View>
        ))}
      </View>
      <View style={[box(theme), { borderColor: theme.colors.warnText, gap: 8 }]}>
        <Kicker header tone="warnText">
          {t("missed.k")}
        </Kicker>
        <Text face="display" weight={700} size={16}>
          {t("missed.title")}
        </Text>
        {(["call", "nobody"] as const).map((k, i) => (
          <View key={k} style={{ flexDirection: "row", gap: 8 }}>
            <Text size={13} weight={700}>
              {i + 1}.
            </Text>
            <Text size={13} style={{ flex: 1 }}>
              <Text size={13} weight={700}>
                {t(`missed.${k}.b`)}
              </Text>{" "}
              <Text size={13} tone="muted">
                {t(`missed.${k}.text`)}
              </Text>
            </Text>
          </View>
        ))}
        <Text size={13} tone="muted">
          {t("missed.free")}
        </Text>
        <CheckRow
          testID="checkout-commitment"
          checked={form.commitment}
          onChange={(on) => c.dispatch({ type: "commitment", on })}
          label={t("commitment", { day: dayWord, phone: basket?.phone_masked ?? "" })}
        />
      </View>
    </View>
  );
}
