/**
 * The card's first screen (the website's MainView + MethodTabs): "SE CONNECTER" with its pulsing
 * dot, "Bon retour.", the two method tabs with a sliding pill (a green dot on the method used
 * last on this device), the "Dernière méthode utilisée" line, then the selected tab's panel.
 */
import { useEffect, useState } from "react";
import { Animated, Platform, Pressable, View } from "react-native";

import { Icon, Label, Text, Title } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { SIGNIN_METHODS, type SigninMethod, type SigninVia } from "../data";
import { usePulse } from "../hooks";
import type { OnDemoTarget } from "../web/components/sms/types";
import { Dot } from "./parts";
import { PasswordTab } from "./PasswordTab";
import { SmsTab } from "./SmsTab";

export interface MainViewProps {
  method: SigninMethod;
  last: SigninMethod | null;
  onMethod: (method: SigninMethod) => void;
  onSignedIn: (via: SigninVia, restored?: boolean) => void;
  onForgot: () => void;
  onDemoTarget: OnDemoTarget;
  onRefused: () => void;
  /** The password tab shows a refusal: the card border turns red. */
  onErrorShown: (shown: boolean) => void;
}

export function MainView({
  method,
  last,
  onMethod,
  onSignedIn,
  onForgot,
  onDemoTarget,
  onRefused,
  onErrorShown,
}: MainViewProps) {
  const t = useTranslations("signin.card");
  const theme = useTheme();
  const pulse = usePulse();
  return (
    <View style={{ gap: 22 }}>
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Animated.View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: theme.colors.red,
              opacity: pulse,
            }}
          />
          <Label tone="redText" weight={600}>
            {t("eyebrow")}
          </Label>
        </View>
        <Title size={34} lineHeight={38} accessibilityRole="header">
          {t("title")}
        </Title>
      </View>

      <View style={{ gap: 10 }}>
        <MethodTabs selected={method} last={last} onSelect={onMethod} />
        {last ? (
          <View testID="last-used" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Dot tone="green" />
            <Text size={12} tone="faint">
              {t("lastUsed")}
            </Text>
          </View>
        ) : null}
      </View>

      <View key={method}>
        {method === "password" ? (
          <PasswordTab
            onSignedIn={(restored) => onSignedIn("password", restored)}
            onForgot={onForgot}
            onUseSms={() => onMethod("sms")}
            onRefused={onRefused}
            onErrorShown={onErrorShown}
          />
        ) : (
          <SmsTab
            onSignedIn={(restored) => onSignedIn("sms", restored)}
            onDemoTarget={onDemoTarget}
          />
        )}
      </View>
    </View>
  );
}

/** "Mot de passe" / "Code SMS": two halves, the pill slides under the selected one. */
function MethodTabs({
  selected,
  last,
  onSelect,
}: {
  selected: SigninMethod;
  last: SigninMethod | null;
  onSelect: (method: SigninMethod) => void;
}) {
  const t = useTranslations("signin.card");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const [width, setWidth] = useState(0);
  const index = SIGNIN_METHODS.indexOf(selected);
  const [slide] = useState(() => new Animated.Value(index));
  useEffect(() => {
    if (theme.reducedMotion) {
      slide.setValue(index);
      return;
    }
    Animated.timing(slide, {
      toValue: index,
      duration: 300,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [index, slide, theme.reducedMotion]);
  const half = Math.max(0, (width - 8) / 2);

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t("tabs.label")}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{
        flexDirection: "row",
        padding: 4,
        borderRadius: theme.radii.tile,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel2,
      }}
    >
      {half > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 4,
            bottom: 4,
            start: 4,
            width: half,
            borderRadius: theme.radii.pill,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            backgroundColor: theme.colors.paper,
            transform: [
              {
                translateX: slide.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, rtl ? -half : half],
                }),
              },
            ],
          }}
        />
      ) : null}
      {SIGNIN_METHODS.map((m) => {
        const active = m === selected;
        return (
          <Pressable
            key={m}
            testID={`method-${m}`}
            accessibilityRole="tab"
            accessibilityLabel={t(`tabs.${m}`)}
            aria-selected={active}
            onPress={() => onSelect(m)}
            style={{
              flex: 1,
              height: 44,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Icon
              name={m === "password" ? "lock" : "message"}
              size={15}
              strokeWidth={2.3}
              tone={active ? "text" : "muted"}
            />
            <Text size={14.5} weight={700} tone={active ? "text" : "muted"}>
              {t(`tabs.${m}`)}
            </Text>
            {last === m ? <Dot tone="green" /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
