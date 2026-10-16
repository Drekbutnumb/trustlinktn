import type { ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider, useAppLocale } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/theme";

import { goHome } from "../navigation";
import { ErrorScreen } from "./ErrorScreen";

/**
 * The last-resort boundary (the website's global-error.tsx): it replaces the root layout when the
 * layout itself throws, so it brings its own theme, words and safe areas (the layout's providers
 * are gone with it). "Réessayer" draws the layout again; "Retour à l'accueil" draws it again on
 * Accueil.
 */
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

/** A layout's own boundary inside the app's providers (the tabs' layout): the same screen. */
export function LayoutErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <ErrorScreen
      error={error}
      edges={["top", "bottom"]}
      onRetry={() => void retry()}
      onHome={() => void retry().then(goHome)}
    />
  );
}
