/**
 * "Mise en route" (website components/steps/SetupCard.tsx, drawing start-desktop): the card that
 * prepares a verified store before it opens. The header ("MISE EN ROUTE", "n sur 4 : …", the
 * quiet saving line), the four steps one under the other (one open at a time), each with its form,
 * then "PEUT ATTENDRE". Controlled: the screen owns the drafts and saves them; a step's "fait"
 * comes from the server (`steps`), never from the form.
 */
import { router, type Href } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Pressable, View } from "react-native";

import { Icon, Kicker, Text, Title } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { otherErrorOf, stepSummaries } from "../../logic";
import { LATER_LINKS, SETUP_STEPS, type StepDef } from "../../web/components/steps/data";
import { progressStage, stepStateOf } from "../../web/components/steps/rules";
import type { SetupCardProps, StepKey, StepState } from "../../web/components/steps/types";
import { FieldError, useTint } from "../parts";
import { DeliveryStep } from "./DeliveryStep";
import { IdentityStep } from "./IdentityStep";
import { ProductStep } from "./ProductStep";
import { ReturnsStep } from "./ReturnsStep";
import { useSummaryWords } from "./words";

/** The website's `--step-*` colours as theme tokens (the fourth step wears the store's tint). */
const STEP_TONE: Record<StepDef["color"], keyof ThemeColors | null> = {
  "--step-amber": "stepAmber",
  "--step-blue": "stepBlue",
  "--step-mint": "stepMint",
  "--stx": null,
};

const CHIP_TONE: Record<StepState, keyof ThemeColors> = {
  todo: "warnText",
  done: "green",
  skipped: "muted",
};

export function SetupCard(props: SetupCardProps) {
  const { store, steps, openStep, onOpenStep, saving, errors } = props;
  const t = useTheme();
  const tint = useTint();
  const tr = useTranslations("setup.steps");
  const locale = useLocale();
  const words = useSummaryWords();
  const summaries = stepSummaries(props, locale, words);

  const total = SETUP_STEPS.length;
  const done = SETUP_STEPS.filter((def) => stepStateOf(steps, def.key) !== "todo").length;
  const stage = progressStage(done, total);
  const otherError = otherErrorOf(errors);

  const bodies: Record<StepKey, ReactNode> = {
    identity: <IdentityStep {...props} />,
    delivery: <DeliveryStep {...props} />,
    returns: <ReturnsStep {...props} />,
    first_product: <ProductStep {...props} />,
  };

  return (
    <View
      testID="setup-card"
      style={{
        borderRadius: t.radii.xl,
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        backgroundColor: t.colors.panel,
        overflow: "hidden",
      }}
    >
      <View style={{ padding: 16, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Kicker color={tint.stx}>{tr("header.kicker")}</Kicker>
          </View>
          <SaveStatus saving={saving} />
        </View>
        <Title size={21} lineHeight={26} testID="setup-title">
          {stage === "ready" ? tr("header.ready") : tr("header.progress", { done, total, stage })}
        </Title>
        <Text size={13} tone="muted" lineHeight={19}>
          {tr("header.line")}
        </Text>
        <FieldError code={otherError} />
      </View>

      {SETUP_STEPS.map((def) => (
        <StepItem
          key={def.key}
          def={def}
          state={stepStateOf(steps, def.key)}
          summary={summaries[def.key]}
          open={openStep === def.key}
          onToggle={() => onOpenStep(openStep === def.key ? null : def.key)}
        >
          {bodies[def.key]}
        </StepItem>
      ))}

      <LaterLinks native={store.kind === "here"} />
    </View>
  );
}

/* ---------------------------------------------------------------- one step */

function StepItem({
  def,
  state,
  summary,
  open,
  onToggle,
  children,
}: {
  def: StepDef;
  state: StepState;
  summary: string | null;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  const tint = useTint();
  const tr = useTranslations("setup.steps");
  const toneKey = state === "done" ? "green" : STEP_TONE[def.color];
  const tone = toneKey ? t.colors[toneKey] : tint.stx;
  const [turn] = useState(() => new Animated.Value(open ? 1 : 0));
  useEffect(() => {
    if (t.reducedMotion) {
      turn.setValue(open ? 1 : 0);
      return;
    }
    Animated.timing(turn, {
      toValue: open ? 1 : 0,
      duration: t.durations.base,
      useNativeDriver: true,
    }).start();
  }, [open, turn, t.reducedMotion, t.durations.base]);

  return (
    <View testID={`step-${def.key}`}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        onPress={onToggle}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 68,
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderTopWidth: 1,
          borderTopColor: t.colors.line2,
          backgroundColor: pressed ? t.colors.panel2 : "transparent",
        })}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: t.radii.strip,
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          <View
            style={{
              position: "absolute",
              top: 0,
              start: 0,
              end: 0,
              bottom: 0,
              backgroundColor: tone,
              opacity: 0.16,
            }}
          />
          <Icon name={def.icon} size={19} color={tone} strokeWidth={2.1} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text face="display" weight={700} size={16}>
            {tr(`list.${def.key}.title`)}
          </Text>
          <Text size={12.5} tone="muted" numberOfLines={2} testID={`step-summary-${def.key}`}>
            {summary ?? tr(`list.${def.key}.hint`)}
          </Text>
        </View>
        <View
          style={{
            height: 24,
            paddingHorizontal: 8,
            borderRadius: 7,
            borderWidth: 1,
            borderColor: t.colors.line,
            justifyContent: "center",
          }}
        >
          <Text
            size={11.5}
            weight={700}
            tone={CHIP_TONE[state]}
            numberOfLines={1}
            testID={`step-state-${def.key}`}
          >
            {tr(`state.${state}`)}
          </Text>
        </View>
        <Animated.View
          style={{
            transform: [
              { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) },
            ],
          }}
        >
          <Icon name="chevronDown" size={15} tone="muted" strokeWidth={2.6} />
        </Animated.View>
      </Pressable>
      {/* kept while closed, so what was typed in it stays */}
      <View
        style={{
          display: open ? "flex" : "none",
          paddingHorizontal: 16,
          paddingBottom: 20,
          paddingTop: 2,
          gap: 14,
        }}
      >
        {children}
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- saving */

/** The quiet saving line ("Enregistrement…", "Enregistré", "Non enregistré"). */
function SaveStatus({ saving }: { saving: SetupCardProps["saving"] }) {
  const t = useTheme();
  const tr = useTranslations("setup.steps.saving");
  if (saving === "idle") return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
      testID="save-status"
    >
      {saving === "saving" ? <ActivityIndicator size="small" color={t.colors.faint} /> : null}
      {saving === "saved" ? <Icon name="check" size={12} tone="faint" strokeWidth={2.6} /> : null}
      <Text
        size={12}
        weight={saving === "error" ? 600 : 400}
        tone={saving === "error" ? "warnText" : "faint"}
      >
        {tr(saving)}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- later */

/** "PEUT ATTENDRE" (drawing `laters`): what the store can do after opening, as small links. */
function LaterLinks({ native }: { native: boolean }) {
  const t = useTheme();
  const tr = useTranslations("setup.steps.later");
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: t.colors.line2,
        backgroundColor: t.colors.input,
        padding: 16,
        gap: 10,
      }}
    >
      <Kicker>{tr("kicker")}</Kicker>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {LATER_LINKS.map((link) => {
          const id = native && link.hereId ? link.hereId : link.id;
          return (
            <Pressable
              key={link.id}
              testID={`later-${id}`}
              accessibilityRole="link"
              onPress={() => router.push(link.href as Href)}
              hitSlop={{ top: 4, bottom: 4 }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                minHeight: 36,
                paddingHorizontal: 11,
                borderRadius: t.radii.pill,
                borderWidth: 1,
                borderColor: pressed ? t.colors.lineHi : t.colors.line,
                backgroundColor: pressed ? t.colors.panel2 : "transparent",
              })}
            >
              <Icon name={link.icon} size={13} tone="muted" strokeWidth={2.1} />
              <Text size={12.5} weight={700} tone="muted">
                {tr(id)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
