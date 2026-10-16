/**
 * The two radio groups of the profile (website profile/ChoiceCards.tsx and StoreKindTiles.tsx):
 * "Vous êtes" (Acheteur / Boutique) and, for a store, "Votre boutique a-t-elle déjà une page
 * ailleurs ?" (a page elsewhere / it starts here). On the phone: full-width rows in one column,
 * the picked one with the website's neutral selected look (2 px text-coloured border, panel2,
 * the filled radio dot; never red) and a light tap.
 */
import * as Haptics from "expo-haptics";
import { Platform, Pressable, View } from "react-native";

import { Icon, Text, type IconName } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { ACCOUNT_TYPES, STORE_KINDS } from "../data";
import type { AccountType, StoreKind } from "../web/types";

function ChoiceRow({
  selected,
  title,
  text,
  icon,
  onPress,
  testID,
}: {
  selected: boolean;
  title: string;
  text: string;
  icon?: IconName;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${text}`}
      onPress={() => {
        if (!selected && Platform.OS !== "web") void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 64,
        padding: selected ? 13 : 14,
        borderRadius: t.radii.strip,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? t.colors.text : pressed ? t.colors.lineHi : t.colors.line,
        backgroundColor: selected ? t.colors.panel2 : "transparent",
      })}
    >
      {icon ? (
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 11,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.colors.panel2,
          }}
        >
          <Icon name={icon} size={19} strokeWidth={2.1} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 3 }}>
        <Text size={15.5} weight={700}>
          {title}
        </Text>
        <Text size={12.5} tone="muted">
          {text}
        </Text>
      </View>
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: 2,
          borderColor: selected ? t.colors.text : t.colors.lineHi,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.colors.text }} /> : null}
      </View>
    </Pressable>
  );
}

export function AccountTypeChoice({ value, onChange }: { value: AccountType; onChange: (v: AccountType) => void }) {
  const t = useTranslations("signup.profile.accountType");
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t("label")} style={{ gap: 10 }}>
      <Text size={14} weight={700}>
        {t("label")}
      </Text>
      {ACCOUNT_TYPES.map((option) => (
        <ChoiceRow
          key={option.id}
          testID={`account-type-${option.id}`}
          selected={option.id === value}
          icon={option.icon}
          title={t(`${option.id}.title`)}
          text={t(`${option.id}.text`)}
          onPress={() => onChange(option.id)}
        />
      ))}
    </View>
  );
}

export function StoreKindChoice({ value, onChange }: { value: StoreKind; onChange: (v: StoreKind) => void }) {
  const t = useTranslations("signup.profile.storeKind");
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t("label")} style={{ gap: 8 }}>
      <Text size={14} weight={700}>
        {t("label")}
      </Text>
      {STORE_KINDS.map((option) => (
        <ChoiceRow
          key={option.id}
          testID={`store-kind-${option.id}`}
          selected={option.id === value}
          icon={option.icon}
          title={t(`${option.id}.title`)}
          text={t(`${option.id}.text`)}
          onPress={() => onChange(option.id)}
        />
      ))}
    </View>
  );
}
