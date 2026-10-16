import { router, type Href } from "expo-router";
import { Pressable } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

/** "Mes preuves": the link in the header of "Mes commandes" (the website's `ProofsLink`). */
export function ProofsLink() {
  const t = useTranslations("proofs");
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(ROUTES.proofs as Href)}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      testID="proofs-link"
      style={({ pressed }) => ({
        height: 32,
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 10,
        borderRadius: theme.radii.sm,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <Icon name="bookmark" size={13} strokeWidth={2.2} />
      <Text size={12.5} weight={700}>
        {t("link")}
      </Text>
    </Pressable>
  );
}
