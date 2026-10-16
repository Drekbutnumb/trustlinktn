/**
 * Step 3, "Les retours" (website steps/ReturnsStep.tsx, drawing `sp.is3`): the ready rules as
 * stamps (a second tap on the picked one clears it) or the store's own words. The server keeps one
 * or the other, never both: picking a rule clears the words, writing words clears the rule. Done
 * (server) = a rule, or words long enough.
 */
import { Pressable, View } from "react-native";

import { Input, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { RETURN_TEXT_MAX } from "../../web/components/steps/data";
import { charsMissing, limitOf } from "../../web/components/steps/rules";
import type { SetupCardProps } from "../../web/components/steps/types";
import { labelOf } from "../../web/data";
import { FieldError, Note } from "../parts";

export function ReturnsStep({ reference, details, onDetailsChange, errors }: SetupCardProps) {
  const t = useTheme();
  const tr = useTranslations("setup.steps");
  const locale = useLocale();
  const min = limitOf(reference, "returns_text_min_length");
  const lacks = charsMissing(details.return_policy_text, min);

  return (
    <View style={{ gap: 10 }} testID="returns-step">
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={tr("list.returns.title")}
        style={{ gap: 8 }}
      >
        {reference.return_policies.map((rule) => {
          const on = details.return_policy === rule.code;
          return (
            <Pressable
              key={rule.code}
              testID={`rule-${rule.code}`}
              accessibilityRole="radio"
              aria-checked={on}
              onPress={() =>
                onDetailsChange(
                  on
                    ? { return_policy: null }
                    : { return_policy: rule.code, return_policy_text: "" },
                )
              }
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 14,
                padding: 13,
                borderRadius: t.radii.lg,
                borderWidth: 1,
                borderColor: on ? t.colors.text : pressed ? t.colors.lineHi : t.colors.line,
                backgroundColor: on ? t.colors.panel2 : "transparent",
                borderBottomWidth: on ? 3 : 1,
                borderBottomColor: on
                  ? t.colors.stepAmber
                  : pressed
                    ? t.colors.lineHi
                    : t.colors.line,
              })}
            >
              <View
                style={{
                  width: 96,
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                  borderRadius: t.radii.sm,
                  borderWidth: 2,
                  borderColor: t.colors.green,
                  transform: [{ rotate: "-4deg" }],
                }}
              >
                <Text caps weight={700} size={11} tone="green" align="center" lineHeight={14}>
                  {labelOf(rule.title, locale)}
                </Text>
              </View>
              <Text size={12.5} tone="muted" style={{ flex: 1 }} lineHeight={18}>
                {labelOf(rule.text, locale)}
              </Text>
            </Pressable>
          );
        })}
        <FieldError code={errors.return_policy} />
      </View>
      <Input
        testID="returns-text"
        multiline
        value={details.return_policy_text}
        placeholder={tr("returns.textPlaceholder")}
        maxLength={RETURN_TEXT_MAX}
        accessibilityLabel={tr("returns.textAria")}
        onChangeText={(text) =>
          onDetailsChange(
            text.trim() && details.return_policy
              ? { return_policy_text: text, return_policy: null }
              : { return_policy_text: text },
          )
        }
      />
      {lacks > 0 ? <Note tone="warnText">{tr("identity.minChars", { min })}</Note> : null}
      <FieldError code={errors.return_policy_text} />
    </View>
  );
}
