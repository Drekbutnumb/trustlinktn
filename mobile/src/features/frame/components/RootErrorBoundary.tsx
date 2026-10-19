import type { ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider, useAppLocale } from "@/lib/i18n";
import { reportAppError } from "@/lib/report-error";
import { ThemeProvider, useTheme } from "@/theme";

import { goHome } from "../navigation";
import { ErrorScreen } from "./ErrorScreen";

export function RootErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <I18nProvider>
          <RootError error={error} retry={retry} />
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function RootError({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportAppError("app_boundary", error), [error]);
  const t = useTheme();
  const { rtl } = useAppLocale();
  return (
    <View style={{ flex: 1, direction: rtl ? "rtl" : "ltr", backgroundColor: t.colors.bg }}>
      <StatusBar style={t.mode === "dark" ? "light" : "dark"} />
      <ErrorScreen
        error={error}
        edges={["top", "bottom"]}
        onRetry={() => void retry()}
        onHome={() => void retry().then(goHome)}
      />
    </View>
  );
}

export function LayoutErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportAppError("app_boundary", error), [error]);
  return (
    <ErrorScreen
      error={error}
      edges={["top", "bottom"]}
      onRetry={() => void retry()}
      onHome={() => void retry().then(goHome)}
    />
  );
}
