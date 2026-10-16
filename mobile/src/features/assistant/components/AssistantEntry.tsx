/**
 * The doors to the assistant (the website's round button and its phone menu row,
 * `AssistantLauncher` / `AssistantMenuEntry`): nothing until the module probe answered, nothing
 * once a call said the module is off, and only the name, never a sentence. Both open the
 * assistant's screen with the current screen's path, so its answers know where you were.
 *
 * - `AssistantRow`: a row for a menu card (the Profil hub), with the mark and its online dot;
 * - `AssistantButton`: the round 44 px button for a title row (`Screen`'s `titleEnd`).
 */
import { router, usePathname, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Icon, Text, tick } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { assistantHref } from "../data";
import { useAssistantOffered } from "../hooks";
import { LogoMark } from "./parts";

function useOpenAssistant(): () => void {
  const pathname = usePathname();
  return () => {
    tick();
    router.push(assistantHref(pathname) as Href);
  };
}

export function AssistantRow({ testID = "menu-assistant" }: { testID?: string }) {
  const t = useTranslations("assistant");
  const theme = useTheme();
  const offered = useAssistantOffered();
  const open = useOpenAssistant();
  if (!offered) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("open")}
      onPress={open}
      testID={testID}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 52,
        paddingVertical: 10,
        paddingHorizontal: 14,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <LogoMark size={20} online />
      <View style={{ flex: 1 }}>
        <Text weight={600} size={15} numberOfLines={1}>
          {t("button")}
        </Text>
      </View>
      <Icon name="chevronRight" size={16} tone="faint" />
    </Pressable>
  );
}

export function AssistantButton({ testID = "assistant-open" }: { testID?: string }) {
  const t = useTranslations("assistant");
  const theme = useTheme();
  const offered = useAssistantOffered();
  const open = useOpenAssistant();
  if (!offered) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("open")}
      onPress={open}
      testID={testID}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: pressed ? theme.colors.panel2 : theme.colors.panel,
        alignItems: "center",
        justifyContent: "center",
      })}
    >
      <LogoMark size={22} online />
    </Pressable>
  );
}
