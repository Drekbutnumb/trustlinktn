/**
 * The guide's windows on the phone (the website's dialogs become sheets): the page dims, the sheet
 * rises from the bottom with its kicker, title, text and content, and the buttons stacked at the
 * bottom (the main one first). A press beside the sheet does nothing and it cannot be dragged
 * away (a decision, with its buttons, as on the website); the phone's back button (Escape in the
 * browser build) is the window's "Plus tard". It opens and closes as every window of the app (the
 * kit's `Window`), keeping its words while it goes.
 */
import { useEffect, type ReactNode } from "react";
import { AccessibilityInfo, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SurfaceProvider, Text, Window } from "@/components/ui";
import { useAppLocale } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { GuideKicker } from "./parts";

export interface GuideSheetProps {
  open: boolean;
  /** The phone's back button / Escape. */
  onEscape: () => void;
  kicker: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
  /** The buttons, stacked (the main one first). */
  footer: ReactNode;
  testID?: string;
}

export function GuideSheet({
  open,
  onEscape,
  kicker,
  title,
  text,
  children,
  footer,
  testID,
}: GuideSheetProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const insets = useSafeAreaInsets();

  // the title is announced when the window opens, not when its words change
  useEffect(() => {
    if (open) AccessibilityInfo.announceForAccessibility(title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Window
      open={open}
      onClose={onEscape}
      dismissible={false}
      role="dialog"
      accessibilityLabel={title}
      testID={testID}
      style={{
        maxHeight: "90%",
        direction: rtl ? "rtl" : "ltr",
        backgroundColor: t.colors.paper,
        borderTopLeftRadius: t.radii.xl,
        borderTopRightRadius: t.radii.xl,
        borderWidth: 1,
        borderBottomWidth: 0,
        borderColor: t.colors.lineHi,
        boxShadow: t.shadows.lg,
        paddingBottom: insets.bottom + 12,
      }}
    >
      {/* the website's thin highlight on the top edge, and the sheet's handle */}
      <View
        style={{
          position: "absolute",
          top: 0,
          start: 24,
          end: 24,
          height: 1,
          backgroundColor: t.colors.hi,
        }}
      />
      <View style={{ alignItems: "center", paddingTop: 8 }}>
        <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: t.colors.lineHi }} />
      </View>
      <SurfaceProvider value="paper">
        <ScrollView
          bounces={false}
          contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 14, paddingBottom: 6 }}
        >
          {typeof kicker === "string" ? <GuideKicker>{kicker}</GuideKicker> : kicker}
          <Text
            face="display"
            weight={700}
            size={23}
            lineHeight={28}
            accessibilityRole="header"
            style={{ marginTop: 10, letterSpacing: -0.4 }}
          >
            {title}
          </Text>
          <Text size={14.5} tone="muted" lineHeight={22} style={{ marginTop: 8 }}>
            {text}
          </Text>
          {children}
        </ScrollView>
        <View style={{ paddingHorizontal: 22, paddingTop: 14, gap: 8 }}>{footer}</View>
      </SurfaceProvider>
    </Window>
  );
}
