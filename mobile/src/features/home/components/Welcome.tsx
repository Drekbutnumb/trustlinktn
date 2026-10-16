/**
 * "BIENVENUE" and the home tour on the phone (website: home/components/Welcome.tsx; drawing
 * home-desktop, first visit). The card shows three ways to start (a buyer's or a store's) and
 * "Lancer la visite guidée", until the tour is seen (`GET /me/tours`); the tour, or the card's
 * close, marks it seen (`PUT /me/tours/home`). The profile replays it (`DELETE`, then
 * `/home?tour=home`). The tour is a card at the bottom, as in "Ma boutique": each step brings its
 * part of the home into view and outlines it; a part not on screen is skipped.
 */
import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View, type LayoutChangeEvent } from "react-native";

import { Button, Icon, IconButton, Text, tick, useTabScreen } from "@/components/ui";
import { useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { welcomeSteps, welcomeTarget, type HomePart } from "../data";
import type { HOME_TOUR } from "../web/litiges-data";

type TourKey = (typeof HOME_TOUR)[number]["key"];

/** The steps the phone words itself: no keyboard keys, a tap instead of a click. */
const PHONE_WORDS: Partial<Record<TourKey, "tourFeed" | "tourStates">> = {
  feed: "tourFeed",
  states: "tourStates",
};

/** The welcome card (signed in, until the tour is seen or the card is closed). */
export function Welcome({
  onClose,
  onTour,
  onPart,
}: {
  /** The card's close: the tour counts as seen. */
  onClose: () => void;
  onTour: () => void;
  /** A tile that points at a part of this screen ("Suivre des boutiques"). */
  onPart: (part: HomePart) => void;
}) {
  const t = useTranslations("home.tour");
  const theme = useTheme();
  const { me } = useMe();
  const store = me?.account_type === "store";
  const name = me?.nickname ?? me?.display_name ?? null;
  return (
    <View
      testID="first-visit"
      style={{
        padding: 16,
        gap: 12,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        borderStartWidth: 3,
        borderStartColor: theme.colors.red,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text face="mono" caps size={11} weight={600} tone="redText">
            {t("k")}
          </Text>
          <Text face="display" weight={700} size={21} lineHeight={26} accessibilityRole="header">
            {t("title", { name: name ?? "none" })}
          </Text>
        </View>
        <IconButton icon="close" label={t("close")} testID="first-visit-close" onPress={onClose} />
      </View>
      <Text size={14} tone="muted" lineHeight={21}>
        {t("text", { kind: store ? "store" : "buyer" })}
      </Text>
      <View style={{ gap: 8 }}>
        {welcomeSteps(me?.account_type).map((w) => {
          const target = welcomeTarget(w.href);
          return (
            <Pressable
              key={w.key}
              testID={`welcome-${w.key}`}
              accessibilityRole={target.kind === "screen" ? "link" : "button"}
              onPress={() => {
                tick();
                if (target.kind === "part") onPart(target.part);
                else router.push(target.href as Href);
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                minHeight: 60,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: theme.radii.tile,
                borderWidth: 1,
                borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
                backgroundColor: pressed ? theme.colors.panel2 : theme.colors.input,
              })}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: theme.radii.md,
                  borderWidth: 1,
                  borderColor: theme.colors.line2,
                  backgroundColor: theme.colors.panel2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={w.icon} size={18} tone="redText" strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={14.5} weight={700}>
                  {t(`steps.${w.key}.title`)}
                </Text>
                <Text size={12.5} tone="muted" lineHeight={18}>
                  {t(`steps.${w.key}.text`)}
                </Text>
              </View>
              <Icon name="chevronRight" size={15} tone="faint" />
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: 6 }}>
        <Button
          testID="tour-start"
          label={t("launch")}
          icon="sparkles"
          variant="outline"
          size="sm"
          onPress={onTour}
        />
        <Text size={12.5} tone="faint">
          {t("launchNote")}
        </Text>
      </View>
    </View>
  );
}

/** The tour's card at the bottom of the home: which step, its words, back and next. */
export function HomeTour({
  steps,
  at,
  onStep,
  onEnd,
}: {
  steps: readonly TourKey[];
  at: number;
  onStep: (index: number) => void;
  onEnd: () => void;
}) {
  const t = useTranslations("home.tour");
  const own = useTranslations("app.home");
  const theme = useTheme();
  const tab = useTabScreen();
  const step = steps[at];
  if (!step) return null;
  const last = at === steps.length - 1;
  const phone = PHONE_WORDS[step];
  // above the bar's raised button
  const raise = tab?.raise ?? 0;
  return (
    <View
      testID="home-tour"
      accessibilityLabel={t("aria")}
      accessibilityLiveRegion="polite"
      style={{
        position: "absolute",
        start: 16,
        end: 16,
        bottom: 12 + raise,
        padding: 16,
        gap: 6,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        borderStartWidth: 3,
        borderStartColor: theme.colors.red,
        backgroundColor: theme.colors.paper,
        boxShadow: theme.shadows.lg,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Text face="mono" caps size={10.5} tone="redText" style={{ flex: 1 }}>
          {t("stepK", { n: at + 1, total: steps.length })}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("quit")}
          onPress={onEnd}
          hitSlop={10}
          testID="home-tour-close"
          style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="close" size={15} tone="muted" />
        </Pressable>
      </View>
      <Text face="display" weight={700} size={19}>
        {t(`tourSteps.${step}.title`)}
      </Text>
      <Text tone="muted" size={13.5} lineHeight={20}>
        {phone ? own(phone) : t(`tourSteps.${step}.text`)}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 }}>
        <View
          style={{ flexDirection: "row", gap: 4 }}
          importantForAccessibility="no-hide-descendants"
        >
          {steps.map((s, i) => (
            <View
              key={s}
              style={{
                height: 6,
                width: i === at ? 18 : 6,
                borderRadius: theme.radii.bar,
                backgroundColor: i === at ? theme.colors.red : theme.colors.lineHi,
              }}
            />
          ))}
        </View>
        <View style={{ flex: 1 }} />
        <Button
          label={t("prev")}
          variant="outline"
          size="sm"
          disabled={at === 0}
          onPress={() => onStep(Math.max(0, at - 1))}
        />
        <Button
          label={last ? t("ok") : t("next")}
          size="sm"
          testID="home-tour-next"
          onPress={() => (last ? onEnd() : onStep(at + 1))}
        />
      </View>
    </View>
  );
}

/**
 * A part of the home a tour step or a welcome tile points at: its size says whether it is on
 * screen (`onSize`), its view is handed over to be measured when the screen scrolls to it
 * (`register`: a part's place moves when a card above it appears), and it is outlined while its
 * tour step is shown.
 */
export function TourPart({
  part,
  on,
  onSize,
  register,
  children,
}: {
  part: HomePart;
  on: boolean;
  onSize: (part: HomePart, height: number) => void;
  register: (part: HomePart, view: View | null) => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      testID={`home-part-${part}`}
      ref={(view) => register(part, view)}
      onLayout={(e: LayoutChangeEvent) => onSize(part, e.nativeEvent.layout.height)}
    >
      {children}
      {on ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: -6,
            bottom: -6,
            start: -6,
            end: -6,
            borderRadius: theme.radii.xl,
            borderWidth: 2,
            borderColor: theme.colors.red,
          }}
        />
      ) : null}
    </View>
  );
}
