import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { ADDRESS_MIN, stepReady, STEPS, type Step } from "../../checkout/rules";
import { articleCount } from "../../logic";
import type { CheckoutCtx } from "./types";

export function StepList({ c, body }: { c: CheckoutCtx; body: (s: Step) => ReactNode }) {
  const t = useTranslations("checkout");
  const theme = useTheme();
  const { view, dispatch, summaryOf } = c;
  return (
    <View style={{ gap: 10 }}>
      {STEPS.map((s, i) => {
        const ready = stepReady(s, view.state);
        const isOpen = s === view.step;
        return (
          <View
            key={s}
            testID={`step-${s}`}
            style={
              isOpen
                ? {
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    backgroundColor: theme.colors.bg,
                    borderRadius: theme.radii.lg,
                    padding: 12,
                  }
                : undefined
            }
          >
            <Pressable
              accessibilityRole="button"
              aria-expanded={isOpen}
              aria-disabled={!(ready && !isOpen)}
              accessibilityLabel={`${i + 1}. ${t(`steps.${s}.title`)}${ready && !isOpen ? `, ${t("edit")}` : ""}`}
              disabled={!(ready && !isOpen)}
              onPress={() => dispatch({ type: "open", step: s })}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
            >
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  borderWidth: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  borderColor:
                    ready && !isOpen
                      ? theme.colors.text
                      : isOpen
                        ? theme.colors.red
                        : theme.colors.lineHi,
                  backgroundColor: ready && !isOpen ? theme.colors.text : "transparent",
                }}
              >
                {ready && !isOpen ? (
                  <Icon name="check" size={13} strokeWidth={3} tone="bg" />
                ) : (
                  <Text size={12} weight={700} tone={isOpen ? "redText" : "muted"}>
                    {i + 1}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text weight={700} size={15} tone={!isOpen && !ready ? "muted" : "text"}>
                  {t(`steps.${s}.title`)}
                </Text>
                {ready && !isOpen ? (
                  <Text size={12.5} tone="muted" numberOfLines={1}>
                    {summaryOf(s)}
                  </Text>
                ) : null}
              </View>
              {ready && !isOpen ? (
                <Text size={13} weight={700}>
                  {t("edit")}
                </Text>
              ) : null}
            </Pressable>
            {isOpen ? <View style={{ marginTop: 12 }}>{body(s)}</View> : null}
          </View>
        );
      })}
    </View>
  );
}

export function CheckoutFooter({
  c,
  totalText,
  busy,
  onConfirm,
}: {
  c: CheckoutCtx;
  totalText: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  const t = useTranslations("checkout");
  const { group, view, dispatch } = c;
  const { step, next, missing, blocked, filled } = view;
  const first = group.lines[0];
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {first ? (
          <ProductPhoto
            url={first.product.photo?.thumb_url}
            seed={first.product.id}
            category={first.product.category_code}
            size={40}
          />
        ) : null}
        <View style={{ flex: 1 }}>
          <Text weight={700} size={13.5} numberOfLines={1}>
            {t("bar.items", { n: articleCount(group), store: group.store.name })}
          </Text>
          <Text size={12} tone="muted" numberOfLines={1}>
            {t("bar.toCourier")} · {t("slip.filled", { n: filled })}
          </Text>
        </View>
        <PriceTag amount={totalText} unit={t("dt")} />
      </View>
      {step === "confirm" ? (
        <Button
          testID="checkout-confirm"
          block
          size="lg"
          label={t("confirm")}
          iconEnd="arrowRight"
          loading={busy}
          disabled={!view.canConfirm || busy || blocked}
          onPress={onConfirm}
        />
      ) : (
        <Button
          testID="checkout-next"
          block
          size="lg"
          label={next ? t("continue", { step: t(`steps.${next}.short`) }) : t("confirm")}
          iconEnd="arrowRight"
          disabled={!view.canContinue || blocked}
          onPress={() => dispatch({ type: "open", step: next })}
        />
      )}
      {missing && !blocked ? (
        <Text
          testID="checkout-missing"
          size={12.5}
          tone="muted"
          numberOfLines={2}
          accessibilityLiveRegion="polite"
          style={{ textAlign: "center" }}
        >
          {t(`missing.${missing}`, { min: ADDRESS_MIN })}
        </Text>
      ) : null}
    </View>
  );
}
