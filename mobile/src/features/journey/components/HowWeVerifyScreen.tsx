/**
 * "Comment on vérifie" (`/how-we-verify`): the website's landing section `#verif` as a screen of the
 * app, read without the website. The title strip, the five steps (each with its mini demo), the
 * three public states of a dispute, the level map (the tier of a scan marked when the link carries
 * `?tier=`), and "Voir sur le site" for the same section on the website.
 *
 * Website: frontend/src/features/journey (Journey, TitleStrip, StepCard, demos) and
 * frontend/src/features/levels (LevelMap, its phone layout LevelList). Static: no API call.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Linking, Platform, View } from "react-native";

import { Button, Card, Icon, OutlineChip, Screen, SectionLabel, Text } from "@/components/ui";
import { LevelMap } from "@/features/levels";
import { webOrigin } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { useThresholds } from "@/lib/thresholds";
import { useTheme } from "@/theme";

import { JOURNEY_STEPS, PUBLIC_STATES, WEBSITE_SECTION, type JourneyStep } from "../data";
import { DEMOS } from "./demos";

export interface HowWeVerifyScreenProps {
  /** The tier of a scan to mark on the level map (a link's `?tier=`); none when absent. */
  tier?: string | null;
}

export function HowWeVerifyScreen({ tier = null }: HowWeVerifyScreenProps) {
  const t = useTranslations("journey");
  const tApp = useTranslations("app.journey");
  const tLevels = useTranslations("levels");
  return (
    <Screen back backLabel={tApp("back")} testID="how-we-verify">
      <TitleStrip />

      <View accessibilityRole="list" accessibilityLabel={t("stepsList")} style={{ gap: 12 }}>
        {JOURNEY_STEPS.map((step, index) => (
          <StepCard key={step.id} step={step} index={index} />
        ))}
      </View>

      <PublicStates />

      <View style={{ gap: 12, marginTop: 6 }}>
        <SectionLabel>{tLevels("title")}</SectionLabel>
        <LevelMap currentTier={tier} />
      </View>

      <Button
        variant="ghost"
        size="md"
        icon="link"
        label={tApp("web")}
        haptic={false}
        style={{ alignSelf: "flex-start" }}
        testID="how-we-verify-web"
        onPress={() =>
          void Linking.openURL(`${webOrigin()}${WEBSITE_SECTION}`).catch(() => undefined)
        }
      />
    </Screen>
  );
}

/* ---------------------------------------------------------------- title strip */

const bold = (chunks: ReactNode) => (
  <Text size={14} weight={700}>
    {chunks}
  </Text>
);

/**
 * The strip that opens the section: the red edge, "COMMENT ON VÉRIFIE", the heading and the note
 * "L'IA prépare le dossier. Une personne décide. Toujours."
 */
function TitleStrip() {
  const theme = useTheme();
  const t = useTranslations("journey");
  return (
    <View
      testID="journey-strip"
      style={{
        flexDirection: "row",
        gap: 14,
        borderRadius: theme.radii.strip,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
        paddingVertical: 14,
        paddingStart: 14,
        paddingEnd: 16,
        boxShadow: theme.shadows.md,
      }}
    >
      <View
        style={{
          width: 4,
          alignSelf: "stretch",
          borderRadius: 2,
          backgroundColor: theme.colors.red,
        }}
      />
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Text
          size={12}
          weight={700}
          tone="redText"
          style={{ textTransform: "uppercase", letterSpacing: 1.4 }}
        >
          {t("label")}
        </Text>
        <Text face="display" size={22} weight={600} lineHeight={26} accessibilityRole="header">
          {t("title")}
        </Text>
        <Text size={14} weight={500} tone="muted" style={{ marginTop: 4 }}>
          {t.rich("note", { b: bold })}
        </Text>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- steps */

/** The card's entrance (website: a 14 px rise, 0.5 s, 0.12 s later per card); none with reduced motion. */
function Rise({ index, children }: { index: number; children: ReactNode }) {
  const theme = useTheme();
  const [v] = useState(() => new Animated.Value(theme.reducedMotion ? 1 : 0));
  useEffect(() => {
    if (theme.reducedMotion) return;
    const run = Animated.timing(v, {
      toValue: 1,
      duration: theme.durations.slow,
      delay: theme.durations.fast * index,
      useNativeDriver: Platform.OS !== "web",
    });
    run.start();
    return () => run.stop();
  }, [v, index, theme.reducedMotion, theme.durations.slow, theme.durations.fast]);
  return (
    <Animated.View
      style={{
        opacity: v,
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** One step: its mini demo, the title and the text (the AI step red-lined). */
function StepCard({ step, index }: { step: JourneyStep; index: number }) {
  const theme = useTheme();
  const t = useTranslations("journey.steps");
  const thresholds = useThresholds();
  const Demo = DEMOS[step.id];
  return (
    <Rise index={index}>
      <Card
        testID={`journey-step-${step.id}`}
        style={[{ gap: 10 }, step.accent ? { borderColor: theme.colors.redLine } : null]}
      >
        <Demo />
        <Text size={16} weight={700} lineHeight={21} accessibilityRole="header">
          {t(`${step.id}.title`)}
        </Text>
        <Text size={14} tone="muted" lineHeight={20}>
          {t.rich(`${step.id}.text`, { b: bold, ...thresholds })}
        </Text>
      </Card>
    </Rise>
  );
}

/* ---------------------------------------------------------------- public states */

/**
 * The three public states of a dispute, in the order a dispute goes through them: the badge as the
 * feed shows it, what it means, and whether it counts in the store's level.
 */
function PublicStates() {
  const theme = useTheme();
  const tApp = useTranslations("app.journey.states");
  const tStates = useTranslations("home.side.guide.states");
  return (
    <View testID="journey-states" style={{ gap: 10, marginTop: 6 }}>
      <SectionLabel>{tApp("title")}</SectionLabel>
      <Text size={13.5} tone="muted" lineHeight={20}>
        {tApp("lead")}
      </Text>
      <Card padded={false}>
        {PUBLIC_STATES.map((row, i) => (
          <View
            key={row.state}
            testID={`journey-state-${row.state}`}
            style={{
              gap: 6,
              paddingHorizontal: 14,
              paddingVertical: 12,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: theme.colors.line2,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <OutlineChip
                label={tStates(row.state)}
                icon={row.icon}
                tone={row.tone}
                border={row.border}
                dashed={row.dashed}
                size="lg"
              />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Icon
                  name={row.counts ? "check" : "clock"}
                  size={12}
                  tone={row.counts ? "green" : "faint"}
                />
                <Text size={11.5} weight={600} tone={row.counts ? "green" : "faint"}>
                  {row.counts ? tApp("counts") : tApp("notYet")}
                </Text>
              </View>
            </View>
            <Text size={13} tone="textSoft" lineHeight={19}>
              {tApp(row.state)}
            </Text>
          </View>
        ))}
      </Card>
    </View>
  );
}
