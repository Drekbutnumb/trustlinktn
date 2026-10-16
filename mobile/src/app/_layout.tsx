import { useFonts } from "expo-font";
import {
  DarkTheme,
  DefaultTheme,
  LocaleProvider,
  Stack,
  ThemeProvider as NavThemeProvider,
  type ErrorBoundaryProps,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useMemo } from "react";
import { Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { PermissionNotice, RootErrorBoundary, ScreenFrame } from "@/features/frame";
import { PushBridge, ShareReceiver } from "@/features/shell";
import { AuthProvider } from "@/lib/auth";
import { I18nProvider, useAppLocale } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/theme";
import { FONT_FILES } from "@/theme/fonts";

void SplashScreen.preventAutoHideAsync();

/** The layout itself threw: the error screen with its own providers (the website's global-error). */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RootErrorBoundary {...props} />;
}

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
                <PermissionNotice />
              </ToastProvider>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * The navigator in the theme's colours, laid out right to left in Arabic. Each screen has its own
 * error boundary (`ScreenFrame`): a render error shows the error screen in its place, the
 * navigator stays. Beside it, what comes from outside the screens: push notifications
 * (`PushBridge`) and "Partager vers TrustLinkTN" (`ShareReceiver`), both drawn as nothing.
 */
function Frame() {
  const t = useTheme();
  const { rtl, locale } = useAppLocale();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(t.colors.bg);
  }, [t.colors.bg]);
  // the browser build: the page says its language and direction, like the website
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    document.documentElement.lang = locale;
    document.documentElement.dir = rtl ? "rtl" : "ltr";
  }, [locale, rtl]);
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
            screenLayout={({ children }) => <ScreenFrame>{children}</ScreenFrame>}
          />
          {/* from outside the screens: push notifications (a tap opens its page), shares to the app */}
          <PushBridge />
          <ShareReceiver />
        </View>
      </NavThemeProvider>
    </LocaleProvider>
  );
}
