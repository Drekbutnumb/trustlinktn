/**
 * The screen's own frame (the website's TopBar, phone row): "Retour" (44 px), the wordmark, the
 * language pill (a sheet with the three languages) and the light / dark button.
 */
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Crescent, Wordmark } from "@/components/brand";
import { Icon, ListRow, Sheet, Text } from "@/components/ui";
import { LOCALES, useAppLocale, useTranslations, type Locale } from "@/lib/i18n";
import { useTheme, useThemeControls } from "@/theme";

export function TopBar({ onBack }: { onBack: () => void }) {
  const t = useTranslations("signin.page");
  const tApp = useTranslations("app.signin");
  const tLocales = useTranslations("common.locales");
  const theme = useTheme();
  const { mode, setMode } = useThemeControls();
  const { locale, rtl, setLocale } = useAppLocale();
  const [languages, setLanguages] = useState(false);

  const square = {
    width: 44,
    height: 44,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.panel,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  };

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Pressable
        testID="signin-back"
        accessibilityRole="button"
        accessibilityLabel={t("back")}
        onPress={onBack}
        style={square}
      >
        <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={16} strokeWidth={2.4} tone="muted" />
      </Pressable>
      <View style={{ flex: 1, alignItems: "flex-start" }}>
        <Wordmark />
      </View>
      <Pressable
        testID="signin-language"
        accessibilityRole="button"
        accessibilityLabel={tApp("language")}
        onPress={() => setLanguages(true)}
        style={[square, { width: undefined, paddingHorizontal: 12, flexDirection: "row", gap: 6 }]}
      >
        <Text face="mono" weight={700} size={12.5}>
          {locale.toUpperCase()}
        </Text>
        <Icon name="chevronDown" size={13} tone="muted" />
      </Pressable>
      <Pressable
        testID="signin-theme"
        accessibilityRole="button"
        accessibilityLabel={t("theme")}
        onPress={() => setMode(mode === "dark" ? "light" : "dark")}
        style={square}
      >
        <Crescent
          size={22}
          fill={theme.colors.text}
          fillOpacity={mode === "dark" ? 0.9 : 0.55}
          mirror={rtl}
        />
      </Pressable>

      <Sheet open={languages} onClose={() => setLanguages(false)} title={tApp("language")}>
        <View style={{ marginHorizontal: -16 }}>
          {LOCALES.map((l: Locale) => (
            <ListRow
              key={l}
              testID={`signin-locale-${l}`}
              title={tLocales(l)}
              chevron={false}
              end={l === locale ? <Icon name="check" size={17} tone="redText" /> : null}
              onPress={() => {
                setLocale(l);
                setLanguages(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </View>
  );
}
