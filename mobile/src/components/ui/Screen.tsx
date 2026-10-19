import { BottomTabBarHeightContext } from "expo-router/tabs";
import { useContext, useRef, type ReactNode, type RefObject } from "react";
import {
  KeyboardAvoidingView,
  RefreshControl,
  ScrollView,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets, type Edge } from "react-native-safe-area-context";

import { useTheme } from "@/theme";

import { Header } from "./Header";
import { KEYBOARD_BEHAVIOR, useFieldInView, useKeyboardShown } from "./keyboard";
import { footerInset } from "./rules";
import { SurfaceProvider } from "./surface";
import { useTabScreen } from "./tab-screen";

export interface ScreenProps {
  title?: string;
  titleEnd?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  edges?: Edge[];
  contentStyle?: ViewStyle;
  footer?: ReactNode;
  back?: boolean | (() => void);
  backLabel?: string;
  backTestID?: string;
  testID?: string;
}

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
  backTestID = "screen-back",
  testID,
}: ScreenProps) {
  const t = useTheme();
  const scrollRef = useRef<ScrollView>(null);
  const field = useFieldInView(scrollRef, !t.reducedMotion);
  const head =
    title || back ? (
      <Header
        title={title}
        end={titleEnd}
        back={back}
        backLabel={backLabel}
        backTestID={backTestID}
        titleLines={0}
        style={{ paddingBottom: 6 }}
      />
    ) : null;
  const pad: ViewStyle = { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28, gap: 14 };
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: t.colors.bg }} testID={testID}>
      <KeyboardAvoidingView behavior={KEYBOARD_BEHAVIOR} style={{ flex: 1 }}>
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            innerViewRef={field.innerRef as RefObject<View>}
            contentContainerStyle={[pad, contentStyle]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onLayout={field.onLayout}
            onScroll={field.onScroll}
            onScrollEndDrag={field.onScroll}
            onMomentumScrollEnd={field.onScroll}
            scrollEventThrottle={field.scrollEventThrottle}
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
        {footer ? <ScreenFooter edges={edges}>{footer}</ScreenFooter> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function ScreenFooter({
  edges = ["top"],
  children,
  testID,
}: {
  edges?: readonly Edge[];
  children: ReactNode;
  testID?: string;
}) {
  const t = useTheme();
  const bottom = useFooterInset(edges);
  return (
    <View
      testID={testID}
      style={{
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 10 + bottom,
        borderTopWidth: 1,
        borderTopColor: t.colors.line,
        backgroundColor: t.colors.paper,
      }}
    >
      <SurfaceProvider value="paper">{children}</SurfaceProvider>
    </View>
  );
}

export function useFooterInset(edges: readonly Edge[] = ["top"]): number {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useContext(BottomTabBarHeightContext);
  const keyboard = useKeyboardShown();
  const tab = useTabScreen();
  return footerInset({
    edges,
    bottomInset: insets.bottom,
    tabBarHeight,
    keyboard,
    raise: tab?.raise ?? 0,
  });
}
