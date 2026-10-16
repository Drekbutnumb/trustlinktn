import { router } from "expo-router";
import { type ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView, View, type ViewStyle } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";

import { useTheme } from "@/theme";

import { useAppLocale } from "@/lib/i18n";

import { Icon } from "./Icon";
import { Title } from "./Text";

export interface ScreenProps {
  /** The page title (the website's AppPage title), shown large at the top. */
  title?: string;
  /** Something on the end of the title row (a button, a count). */
  titleEnd?: ReactNode;
  children: ReactNode;
  /** Scrolls by default; `false` for screens with their own list (FlatList). */
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Safe-area edges; the tab bar covers the bottom inside tabs. */
  edges?: Edge[];
  contentStyle?: ViewStyle;
  /** Fixed at the bottom (a decision bar, a "Commander" button). */
  footer?: ReactNode;
  /** A back arrow before the title (screens pushed above the tabs); a function to go somewhere else. */
  back?: boolean | (() => void);
  /** Its accessible name (e.g. the website's "Retour"). */
  backLabel?: string;
  testID?: string;
}

/** Every screen: the theme's background, safe areas, the title row, pull to refresh. */
export function Screen({
  title,
  titleEnd,
  children,
  scroll = true,
  onRefresh,
  refreshing = false,
  edges = ["top"],
  contentStyle,
  footer,
  back,
  backLabel = "back",
  testID,
}: ScreenProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const goBack = () => {
    if (typeof back === "function") back();
    else if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/home");
  };
  const head =
    title || back ? (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 6 }}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            onPress={goBack}
            hitSlop={8}
            testID="screen-back"
            style={{
              width: 40,
              height: 40,
              borderRadius: t.radii.md,
              borderWidth: 1,
              borderColor: t.colors.line,
              alignItems: "center",
              justifyContent: "center",
              transform: rtl ? [{ scaleX: -1 }] : undefined,
            }}
          >
            <Icon name="arrowLeft" size={18} />
          </Pressable>
        ) : null}
        <Title size={26} style={{ flex: 1 }} accessibilityRole="header">
          {title ?? ""}
        </Title>
        {titleEnd}
      </View>
    ) : null;
  const pad: ViewStyle = { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28, gap: 14 };
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: t.colors.bg }} testID={testID}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[pad, contentStyle]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={t.colors.red}
                colors={[t.colors.red]}
                progressBackgroundColor={t.colors.panel2}
              />
            ) : undefined
          }
        >
          {head}
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, pad, contentStyle]}>
          {head}
          {children}
        </View>
      )}
      {footer ? (
        <View
          style={{
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderTopWidth: 1,
            borderTopColor: t.colors.line,
            backgroundColor: t.colors.paper,
          }}
        >
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
