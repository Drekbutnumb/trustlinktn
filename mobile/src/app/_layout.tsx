import "@/lib/plural-rules";
import "@/lib/intl-fill";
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

import { ScreenEnter, ToastProvider, useModalScreenMotion, useStackMotion } from "@/components/ui";
import { PermissionNotice, RootErrorBoundary, ScreenFrame } from "@/features/frame";
import { GuideHost } from "@/features/guide";
import { AuthGate, PushBridge, ShareReceiver } from "@/features/shell";
import { AuthProvider } from "@/lib/auth";
import { useErrorReports } from "@/lib/report-error";
import { getItem, KEYS } from "@/lib/storage";
import { dark, light } from "@/shared/tokens";
import { I18nProvider, useAppLocale } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/theme";
import { FONT_FILES } from "@/theme/fonts";

void SplashScreen.preventAutoHideAsync();
void SystemUI.setBackgroundColorAsync(
  getItem(KEYS.theme) === "light" ? light.colors.bg : dark.colors.bg,
);

const MODAL_ROUTES: readonly string[] = ["disputes/new"];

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

function Frame() {
  useErrorReports();
  const t = useTheme();
  const { rtl, locale } = useAppLocale();
  const stack = useStackMotion();
  const modal = useModalScreenMotion();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(t.colors.bg);
  }, [t.colors.bg]);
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
            screenOptions={stack}
            screenLayout={({ children, navigation, route }) => (
              <ScreenFrame>
                <ScreenEnter
                  navigation={navigation}
                  route={route}
                  kind={MODAL_ROUTES.includes(route.name) ? "rise" : "push"}
                >
                  {children}
                </ScreenEnter>
              </ScreenFrame>
            )}
          >
            <Stack.Screen name="index" />
            {MODAL_ROUTES.map((name) => (
              <Stack.Screen key={name} name={name} options={modal} />
            ))}
          </Stack>
          <AuthGate />
          <GuideHost />
          <PushBridge />
          <ShareReceiver />
        </View>
      </NavThemeProvider>
    </LocaleProvider>
  );
}
