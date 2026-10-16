/**
 * The two radio groups of the profile (website profile/ChoiceCards.tsx and StoreKindTiles.tsx):
 * "Vous êtes" (Acheteur / Boutique) and, for a store, "Votre boutique a-t-elle déjà une page
 * ailleurs ?" (a page elsewhere / it starts here). On the phone: the kit's option rows in one
 * column (the website's neutral selected look, never red) with the icon in its tile.
 */
import { View } from "react-native";

import { OptionRow, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { ACCOUNT_TYPES, STORE_KINDS } from "../data";
import type { AccountType, StoreKind } from "../web/types";

export function AccountTypeChoice({
  value,
  onChange,
}: {
  value: AccountType;
  onChange: (v: AccountType) => void;
}) {
  const t = useTranslations("signup.profile.accountType");
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t("label")} style={{ gap: 10 }}>
      <Text size={14} weight={700}>
        {t("label")}
      </Text>
      {ACCOUNT_TYPES.map((option) => (
        <OptionRow
          iconTile
          key={option.id}
          testID={`account-type-${option.id}`}
          selected={option.id === value}
          icon={option.icon}
          label={t(`${option.id}.title`)}
          hint={t(`${option.id}.text`)}
          onPress={() => onChange(option.id)}
        />
      ))}
    </View>
  );
}

export function StoreKindChoice({
  value,
  onChange,
}: {
  value: StoreKind;
  onChange: (v: StoreKind) => void;
}) {
  const t = useTranslations("signup.profile.storeKind");
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t("label")} style={{ gap: 8 }}>
      <Text size={14} weight={700}>
        {t("label")}
      </Text>
      {STORE_KINDS.map((option) => (
        <OptionRow
          iconTile
          key={option.id}
          testID={`store-kind-${option.id}`}
          selected={option.id === value}
          icon={option.icon}
          label={t(`${option.id}.title`)}
          hint={t(`${option.id}.text`)}
          onPress={() => onChange(option.id)}
        />
      ))}
    </View>
  );
}
