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
import { PushBridge, ShareReceiver } from "@/features/shell";
import { AuthProvider } from "@/lib/auth";
import { getItem, KEYS } from "@/lib/storage";
import { dark, light } from "@/shared/tokens";
import { I18nProvider, useAppLocale } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/theme";
import { FONT_FILES } from "@/theme/fonts";

void SplashScreen.preventAutoHideAsync();
// the phone's own ground under the app from the start, in the reader's theme (no white frame
// between two screens in dark mode); the frame keeps it in step when the theme changes
void SystemUI.setBackgroundColorAsync(
  getItem(KEYS.theme) === "light" ? light.colors.bg : dark.colors.bg,
);

/** The routes that are windows (a close cross, not a back arrow): they rise from the bottom. */
const MODAL_ROUTES: readonly string[] = ["disputes/new"];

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
 * navigator stays. Over it, the guide "Premiers pas" (`GuideHost`: its windows and the lit step,
 * signed in only). Beside it, what comes from outside the screens: push notifications
 * (`PushBridge`) and "Partager vers TrustLinkTN" (`ShareReceiver`), both drawn as nothing.
 */
function Frame() {
  const t = useTheme();
  const { rtl, locale } = useAppLocale();
  const stack = useStackMotion();
  const modal = useModalScreenMotion();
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
          {/* the motion language's screen changes (@/components/ui transitions.tsx): a push
              slides in from the end side, the claim window rises from the bottom */}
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
            {/* the first route stays the first (only options are given here) */}
            <Stack.Screen name="index" />
            {MODAL_ROUTES.map((name) => (
              <Stack.Screen key={name} name={name} options={modal} />
            ))}
          </Stack>
          {/* the guide over the screens (the dimmed screen and its card, its windows) */}
          <GuideHost />
          {/* from outside the screens: push notifications (a tap opens its page), shares to the app */}
          <PushBridge />
          <ShareReceiver />
        </View>
      </NavThemeProvider>
    </LocaleProvider>
  );
}
