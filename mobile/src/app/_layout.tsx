import { useFonts } from "expo-font";
import {
  DarkTheme,
  DefaultTheme,
  LocaleProvider,
  Stack,
  ThemeProvider as NavThemeProvider,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { AuthProvider } from "@/lib/auth";
import { I18nProvider, useAppLocale } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/theme";
import { FONT_FILES } from "@/theme/fonts";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <I18nProvider>
            <AuthProvider>
              <ToastProvider>
                <Frame />
              </ToastProvider>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** The navigator in the theme's colours, laid out right to left in Arabic. */
function Frame() {
  const t = useTheme();
  const { rtl } = useAppLocale();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(t.colors.bg);
  }, [t.colors.bg]);
  const navTheme = useMemo(() => {
    const base = t.mode === "dark" ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: t.colors.red,
        background: t.colors.bg,
        card: t.colors.paper,
        text: t.colors.text,
        border: t.colors.line,
        notification: t.colors.red,
      },
    };
  }, [t]);
  return (
    <LocaleProvider direction={rtl ? "rtl" : "ltr"}>
      <NavThemeProvider value={navTheme}>
        <View style={{ flex: 1, direction: rtl ? "rtl" : "ltr", backgroundColor: t.colors.bg }}>
          <StatusBar style={t.mode === "dark" ? "light" : "dark"} />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: t.colors.bg },
              animation: t.reducedMotion ? "none" : "default",
            }}
          />
        </View>
      </NavThemeProvider>
    </LocaleProvider>
  );
}
