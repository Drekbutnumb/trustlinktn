/**
 * Signed in (the website's SuccessView): the green check popping in, "Bon retour, @pseudo." from
 * the loaded profile, a chip with the unread notifications when there are some, how the visitor
 * got in, and a red bar filling for 2.4 s before the screen goes back where the visitor came
 * from (or to `next`, or Accueil). The phone also gives a success buzz.
 */
import { useEffect, useRef, useState } from "react";
import { Animated, Platform, View } from "react-native";

import { Icon, Text, Title } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { REDIRECT_MS, type SigninVia } from "../data";
import { haptic } from "../hooks";
import { Dot } from "./parts";

export interface SuccessViewProps {
  via: SigninVia;
  /** Going back to a page (a `next` path or the screen before), else to Accueil. */
  goesBack: boolean;
  restored?: boolean;
  /** Called once the bar is full. */
  onDone: () => void;
}

export function SuccessView({ via, goesBack, restored = false, onDone }: SuccessViewProps) {
  const t = useTranslations("signin.done");
  const theme = useTheme();
  const { user } = useAuth();
  const nickname = user?.nickname ?? null;
  const unread = user?.unread_notifications ?? 0;
  const [pop] = useState(() => new Animated.Value(theme.reducedMotion ? 1 : 0.4));
  const [fill] = useState(() => new Animated.Value(0));
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    haptic("success");
    const ms = restored ? REDIRECT_MS * 2 : REDIRECT_MS;
    if (!theme.reducedMotion) {
      Animated.spring(pop, {
        toValue: 1,
        friction: 5,
        tension: 120,
        useNativeDriver: Platform.OS !== "web",
      }).start();
    }
    Animated.timing(fill, {
      toValue: 1,
      duration: theme.reducedMotion ? 0 : ms,
      useNativeDriver: false,
    }).start();
    const id = setTimeout(() => done.current(), ms);
    return () => clearTimeout(id);
    // once, when the welcome opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View
      testID="signin-done"
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      style={{ alignItems: "center", gap: 16, paddingTop: 10, paddingBottom: 4 }}
    >
      <Animated.View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: theme.colors.green,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scale: pop }],
        }}
      >
        <Icon name="check" size={30} strokeWidth={3} tone="bg" />
      </Animated.View>
      <Title size={30} align="center" accessibilityRole="header">
        {nickname
          ? t.rich("title", {
              nickname,
              nick: (chunks) => (
                <Text
                  face="display"
                  weight={700}
                  size={30}
                  tone="redText"
                  style={{ writingDirection: "ltr" }}
                >
                  {chunks}
                </Text>
              ),
            })
          : t("titleNoName")}
      </Title>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
        {unread > 0 ? (
          <View testID="signin-unread" style={chip(theme)}>
            <Dot tone="red" />
            <Text size={12.5} weight={700}>
              {t("unread", { count: unread })}
            </Text>
          </View>
        ) : null}
        <View testID="signin-via" style={chip(theme)}>
          <Text size={12.5} weight={700} tone="muted">
            {t(`via.${via}`)}
          </Text>
        </View>
      </View>
      {restored ? (
        <Text size={13.5} weight={700} tone="green" align="center">
          {t("restored")}
        </Text>
      ) : null}
      <View style={{ alignSelf: "stretch", gap: 8, marginTop: 4 }}>
        <View
          style={{
            height: 4,
            borderRadius: 2,
            backgroundColor: theme.colors.line2,
            overflow: "hidden",
          }}
        >
          <Animated.View
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              start: 0,
              backgroundColor: theme.colors.red,
              width: fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
            }}
          />
        </View>
        <Text size={12.5} tone="muted" align="center">
          {goesBack ? t("backTo") : t("backHome")}
        </Text>
      </View>
    </View>
  );
}

function chip(theme: ReturnType<typeof useTheme>) {
  return {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 13,
    backgroundColor: theme.colors.panel2,
  };
}
