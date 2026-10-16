/**
 * Step 1, "L'enseigne" (website steps/IdentityStep.tsx, drawing `sp.is1`): the name and the one
 * line, the store type (four cards), what it sells (pills), the shop hashtags, the real shop and
 * the logo. Done (server) = the line long enough, a type and at least one category. A store with
 * a page elsewhere first gets "Remplir depuis ma page" (STO-8).
 */
import { Pressable, View } from "react-native";

import { Icon, Input, Kicker, Pill, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { storeTypeIcon, TAGLINE_MAX } from "../../web/components/steps/data";
import { charsMissing, limitOf } from "../../web/components/steps/rules";
import type { SetupCardProps } from "../../web/components/steps/types";
import { labelOf } from "../../web/data";
import { FieldError, Note } from "../parts";
import { HashtagsField, LogoRow, ShopFields } from "./IdentityParts";
import { PrefillButton } from "./PrefillButton";

export function IdentityStep(props: SetupCardProps) {
  const { store, reference, details, onDetailsChange, errors } = props;
  const t = useTheme();
  const tr = useTranslations("setup.steps.identity");
  const locale = useLocale();
  const native = store.kind === "here";
  // A store born here edits its own name; a store with a page shows its page's name, read-only.
  const name = native ? details.name : details.name || store.profile?.name || "";
  const taglineMin = limitOf(reference, "tagline_min_length");
  const taglineLacks = charsMissing(details.tagline, taglineMin);
  const categories = reference.categories.filter((item) => item.parent === null);

  return (
    <View style={{ gap: 14 }} testID="identity-step">
      {props.prefill && !native ? <PrefillButton store={store} prefill={props.prefill} /> : null}

      <View style={{ gap: 8 }}>
        <Input
          testID="name-input"
          label={tr("name")}
          value={name}
          editable={native}
          accessibilityLabel={tr("nameAria")}
          maxLength={limitOf(reference, "name_max_length")}
          onChangeText={(text) => {
            if (native) onDetailsChange({ name: text });
          }}
          style={native ? undefined : { color: t.colors.muted }}
          error={null}
        />
        <Input
          testID="tagline-input"
          label={tr("tagline")}
          value={details.tagline}
          maxLength={TAGLINE_MAX}
          placeholder={tr("taglinePlaceholder")}
          accessibilityLabel={tr("taglineAria")}
          onChangeText={(text) => onDetailsChange({ tagline: text })}
        />
        <Note>{native ? tr("noteHere") : tr("noteFromPage")}</Note>
        {taglineLacks > 0 ? (
          <Note tone="warnText">{tr("minChars", { min: taglineMin })}</Note>
        ) : null}
        <FieldError code={errors.name} max={limitOf(reference, "name_max_length")} />
        <FieldError code={errors.tagline} />
      </View>

      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        <Kicker>{tr("type")}</Kicker>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {reference.store_types.map((type) => {
            const on = details.store_type === type.code;
            return (
              <Pressable
                key={type.code}
                testID={`type-${type.code}`}
                accessibilityRole="radio"
                aria-checked={on}
                onPress={() => onDetailsChange({ store_type: type.code })}
                style={({ pressed }) => ({
                  flexBasis: "46%",
                  flexGrow: 1,
                  minHeight: 92,
                  gap: 6,
                  padding: 12,
                  borderRadius: t.radii.strip,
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
                <Icon
                  name={storeTypeIcon(type.code)}
                  size={18}
                  tone="stepAmber"
                  strokeWidth={2.1}
                />
                <Text weight={700} size={13.5}>
                  {labelOf(type.name, locale)}
                </Text>
                {type.hint ? (
                  <Text size={11.5} tone="muted" lineHeight={15}>
                    {labelOf(type.hint, locale)}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <FieldError code={errors.store_type} />
      </View>

      <View style={{ gap: 8 }}>
        <Kicker>{tr("categories")}</Kicker>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {categories.map((category) => {
            const on = details.categories.includes(category.code);
            return (
              <Pill
                role="checkbox"
                key={category.code}
                testID={`category-${category.code}`}
                label={labelOf(category.name, locale)}
                on={on}
                onPress={() =>
                  onDetailsChange({
                    categories: on
                      ? details.categories.filter((code) => code !== category.code)
                      : [...details.categories, category.code],
                  })
                }
              />
            );
          })}
        </View>
        <FieldError code={errors.categories} />
      </View>

      <HashtagsField {...props} />
      <ShopFields {...props} />
      <LogoRow {...props} name={name} />
    </View>
  );
}
