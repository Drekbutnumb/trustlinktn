/**
 * The reader's preferences on the phone: the language, light / dark and reduced motion (the
 * website's language pill and sun / moon switch, in every page's title row, guests too).
 *
 * - `PreferencesCard`: the controls themselves (the Profil tab shows them inline);
 * - `PreferencesSheet`: the same controls in a sheet, for screens without Profil (a guest);
 * - `PreferencesButton`: the 44 px globe button of a title row that opens the sheet.
 */
import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Segmented, Sheet, SwitchRow, tap, Text } from "@/components/ui";
import { LOCALES, useAppLocale, useTranslations, type Locale } from "@/lib/i18n";
import { useTheme, useThemeControls } from "@/theme";

export function PreferencesCard({ localeTestID = "locale-switch" }: { localeTestID?: string }) {
  const tApp = useTranslations("app.profileTab");
  const tLocales = useTranslations("common.locales");
  const { locale, setLocale } = useAppLocale();
  const theme = useTheme();
  const { setMode, setReducedMotion } = useThemeControls();
  return (
    <View style={{ gap: 6 }}>
      <Text size={13} weight={600} tone="muted">
        {tApp("language")}
      </Text>
      <Segmented
        testID={localeTestID}
        options={LOCALES.map((l) => ({ id: l, label: tLocales(l) }))}
        value={locale}
        onChange={(l: Locale) => setLocale(l)}
      />
      <SwitchRow
        label={tApp("darkMode")}
        value={theme.mode === "dark"}
        onChange={(on) => setMode(on ? "dark" : "light")}
      />
      <SwitchRow
        label={tApp("reducedMotion")}
        value={theme.reducedMotion}
        onChange={setReducedMotion}
      />
    </View>
  );
}

export function PreferencesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const tApp = useTranslations("app.profileTab");
  return (
    <Sheet open={open} onClose={onClose} title={tApp("preferences")} testID="prefs-sheet">
      <PreferencesCard localeTestID="prefs-locale-switch" />
    </Sheet>
  );
}

/** The globe of a title row: opens the preferences sheet. */
export function PreferencesButton({ testID = "prefs-open" }: { testID?: string }) {
  const tPrefs = useTranslations("app.prefs");
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={tPrefs("open")}
        onPress={() => {
          tap();
          setOpen(true);
        }}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: pressed ? theme.colors.panel2 : theme.colors.panel,
          alignItems: "center",
          justifyContent: "center",
        })}
      >
        <Globe size={19} color={theme.colors.text} />
      </Pressable>
      <PreferencesSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** A globe (the language), drawn like the kit's 24 x 24 stroke icons (the kit has none). */
function Globe({ size, color }: { size: number; color: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2.1}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Circle cx={12} cy={12} r={10} />
      <Path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <Path d="M2 12h20" />
    </Svg>
  );
}
