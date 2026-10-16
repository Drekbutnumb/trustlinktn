/**
 * The mini demos at the top of the five step cards (website `components/demos/*`): illustrations
 * only, hidden from screen readers (the card's title and text say it all). The values drawn in them
 * are the website's illustrative ones (`../web/facts`), never live data or real evidence. Motion is
 * small and stops with reduced motion: the scan beam of the AI step and the flipping chip of the
 * public step.
 */
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Animated, Platform, View, type DimensionValue, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";

import { Chip, Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { JourneyStepId } from "../data";
import { JOURNEY_DEMO } from "../web/facts";

/** The drawing's 118 px frame (input colour, thin border, clipped). */
const FRAME_HEIGHT = 118;

function DemoFrame({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        {
          height: FRAME_HEIGHT,
          overflow: "hidden",
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: t.colors.line2,
          backgroundColor: t.colors.input,
          padding: 10,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Tiny uppercase caption of a mock document ("CAPTURE CHAT", "REÇU"). */
function Caption({ children }: { children: string }) {
  return (
    <Text
      size={8.5}
      weight={700}
      tone="muted"
      lineHeight={11}
      numberOfLines={1}
      style={{ textTransform: "uppercase", letterSpacing: 0.5 }}
    >
      {children}
    </Text>
  );
}

/** A greyed text line of a mock document. */
function Bar({
  width,
  thin = false,
  red = false,
}: {
  width: DimensionValue;
  thin?: boolean;
  red?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        width,
        height: thin ? 4 : 5,
        borderRadius: t.radii.bar,
        backgroundColor: red ? t.colors.redText : t.colors.lineHi,
      }}
    />
  );
}

/** A value the AI pulled out of the screenshot: mono, on a red tint, always left to right. */
function Extracted({ children, end = false }: { children: string; end?: boolean }) {
  const t = useTheme();
  return (
    <View
      style={{
        alignSelf: end ? "flex-end" : "flex-start",
        borderRadius: t.radii.bar,
        backgroundColor: t.colors.accBg,
        paddingHorizontal: 4,
      }}
    >
      <Text face="mono" size={8.5} weight={700} lineHeight={12} style={{ writingDirection: "ltr" }}>
        {children}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- 1. evidence */

/** "Preuves obligatoires": a chat capture, a receipt over it with the total, the "obligatoire" chip. */
function EvidenceDemo() {
  const t = useTranslations("journey.demo");
  const theme = useTheme();
  const doc: ViewStyle = {
    position: "absolute",
    gap: 5,
    padding: 8,
    borderRadius: theme.radii.sm,
    borderWidth: 1,
    borderColor: theme.colors.lineHi,
  };
  return (
    <DemoFrame>
      <View
        style={[
          doc,
          { start: 12, top: 22, height: 70, width: 96, backgroundColor: theme.colors.panel2 },
        ]}
      >
        <Caption>{t("chatCapture")}</Caption>
        <Bar width="62%" />
        <Bar width="82%" />
        <Bar width="44%" red />
      </View>
      <View
        style={[
          doc,
          {
            start: 76,
            top: 8,
            height: 88,
            width: 84,
            backgroundColor: theme.colors.paper,
            boxShadow: theme.shadows.md,
          },
        ]}
      >
        <Caption>{t("receipt")}</Caption>
        <Bar width="80%" />
        <Bar width="60%" />
        <Text
          face="mono"
          size={10.5}
          weight={600}
          style={{ marginTop: "auto", alignSelf: "flex-start", writingDirection: "ltr" }}
        >
          {JOURNEY_DEMO.amount}
        </Text>
      </View>
      <View style={{ position: "absolute", end: 8, bottom: 8 }}>
        <Chip label={t("required")} variant="accent" size="sm" />
      </View>
    </DemoFrame>
  );
}

/* ---------------------------------------------------------------- 2. AI */

/** The red beam going down the mock screenshot (website `ScanBeam`); still with reduced motion. */
function ScanBeam({ height }: { height: number }) {
  const theme = useTheme();
  const [v] = useState(() => new Animated.Value(0));
  const still = theme.reducedMotion;
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: theme.durations.sweep * 2,
        useNativeDriver: Platform.OS !== "web",
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [still, v, theme.durations.sweep]);
  if (still) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        start: 0,
        end: 0,
        top: 0,
        height: 2,
        backgroundColor: theme.colors.redHi,
        opacity: 0.45,
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) },
        ],
      }}
    />
  );
}

/**
 * "L'IA lit et vérifie": a mini screenshot with the number, amount and date picked out; next to
 * it the Derja quote, the claim type it maps to, the three ticked checks and the confidence bar.
 */
function AiDemo() {
  const t = useTranslations("journey.demo");
  const theme = useTheme();
  return (
    <DemoFrame style={{ flexDirection: "row", gap: 8, padding: 8 }}>
      <View
        style={{
          width: 84,
          gap: 5,
          overflow: "hidden",
          borderRadius: theme.radii.sm,
          borderWidth: 1,
          borderColor: theme.colors.lineHi,
          backgroundColor: theme.colors.panel2,
          paddingHorizontal: 6,
          paddingVertical: 7,
        }}
      >
        <Bar thin width="70%" />
        <Extracted>{JOURNEY_DEMO.number}</Extracted>
        <Bar thin width="85%" />
        <Extracted end>{JOURNEY_DEMO.amount}</Extracted>
        <Bar thin width="55%" />
        <Extracted>{JOURNEY_DEMO.date}</Extracted>
        <ScanBeam height={FRAME_HEIGHT - 32} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text size={10} tone="muted" lineHeight={13} numberOfLines={1}>
          {t("quote")}
        </Text>
        <Text size={11} weight={700} lineHeight={13} numberOfLines={1}>
          {t("classified")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {JOURNEY_DEMO.checks.map((check) => (
            <Chip key={check} label={t(`checks.${check}`)} variant="green" size="sm" />
          ))}
        </View>
        <View style={{ marginTop: "auto", flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View
            style={{
              flex: 1,
              height: 4,
              overflow: "hidden",
              borderRadius: theme.radii.bar,
              backgroundColor: theme.colors.line2,
            }}
          >
            <View
              style={{
                width: `${JOURNEY_DEMO.confidence}%`,
                height: "100%",
                backgroundColor: theme.colors.red,
              }}
            />
          </View>
          <Text face="mono" size={9.5} tone="muted" style={{ writingDirection: "ltr" }}>
            {t("confidence", { confidence: JOURNEY_DEMO.confidence })}
          </Text>
        </View>
      </View>
    </DemoFrame>
  );
}

/* ---------------------------------------------------------------- 3. review */

/** The "Dossier IA reçu" shield: the shield in the text colour, its tick in green. */
function ShieldTick() {
  const theme = useTheme();
  return (
    <View style={{ width: 40, height: 40 }}>
      <Icon name="shield" size={40} strokeWidth={1.6} />
      <View style={{ position: "absolute", top: 0, start: 0 }}>
        <Svg width={40} height={40} viewBox="0 0 24 24">
          {/* the tick of the kit's `shieldCheck` icon */}
          <Path
            d="M9 12l2 2 4-4"
            fill="none"
            stroke={theme.colors.green}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>
    </View>
  );
}

/** One of the moderator's two choices (a chip as tall as a button, as in the drawing). */
function Choice({ label, ok }: { label: string; ok: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        height: 34,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 6,
        borderRadius: theme.radii.sm,
        borderWidth: 1,
        borderColor: ok ? theme.colors.okLine : theme.colors.lineHi,
        backgroundColor: ok ? theme.colors.greenBg : theme.colors.panel2,
      }}
    >
      <Text size={10.5} weight={700} tone={ok ? "green" : "muted"} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/**
 * "Une personne examine": the AI file lands (the shield with its tick), its facts next to it, and
 * the moderator's two choices: confirm, or ask for more evidence.
 */
function ReviewDemo() {
  const t = useTranslations("journey.demo");
  return (
    <DemoFrame style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <ShieldTick />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text size={12} weight={700} numberOfLines={1}>
            {t("fileReceived")}
          </Text>
          <Text size={10.5} tone="muted" lineHeight={14} numberOfLines={3}>
            {t("fileFacts", { confidence: JOURNEY_DEMO.confidence })}
          </Text>
        </View>
      </View>
      <View style={{ marginTop: "auto", flexDirection: "row", gap: 6 }}>
        <Choice label={t("confirm")} ok />
        <Choice label={t("askEvidence")} ok={false} />
      </View>
    </DemoFrame>
  );
}

/* ---------------------------------------------------------------- 4. reply */

/** One chat bubble, its tail on the speaker's side in either text direction. */
function Bubble({ children, mine }: { children: ReactNode; mine: boolean }) {
  const theme = useTheme();
  const r = theme.radii.md;
  return (
    <View
      style={{
        alignSelf: mine ? "flex-end" : "flex-start",
        maxWidth: "88%",
        paddingHorizontal: 9,
        paddingVertical: 6,
        borderWidth: 1,
        borderColor: mine ? theme.colors.redLine : theme.colors.lineHi,
        backgroundColor: mine ? theme.colors.accBg : theme.colors.panel2,
        borderTopStartRadius: r,
        borderTopEndRadius: r,
        borderBottomStartRadius: mine ? r : theme.radii.bar,
        borderBottomEndRadius: mine ? theme.radii.bar : r,
      }}
    >
      <Text size={11} lineHeight={15} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

/** "Droit de réponse": the buyer's bubble, the store's reply with its proof, the "preuve jointe" chip. */
function ReplyDemo() {
  const t = useTranslations("journey.demo");
  return (
    <DemoFrame style={{ justifyContent: "center", gap: 6 }}>
      <Bubble mine={false}>
        {t.rich("claimBubble", {
          muted: (chunks) => (
            <Text size={11} tone="muted">
              {chunks}
            </Text>
          ),
        })}
      </Bubble>
      <Bubble mine>{t("replyBubble")}</Bubble>
      <View style={{ alignSelf: "flex-end" }}>
        <Chip label={t("replyChip")} variant="neutral" size="sm" />
      </View>
    </DemoFrame>
  );
}

/* ---------------------------------------------------------------- 5. public */

/**
 * "Public : des faits": the level chip turns from "En cours d'examen" to the red "Signalements
 * corroborés" and back (the drawing's flip), over the two facts that go with it: the count with
 * the claim type, and the padlock (the evidence stays private). Still with reduced motion.
 */
function PublicDemo() {
  const t = useTranslations("journey.demo");
  const theme = useTheme();
  const [v] = useState(() => new Animated.Value(0));
  const still = theme.reducedMotion;
  useEffect(() => {
    if (still) return;
    const native = Platform.OS !== "web";
    const hold = theme.durations.sweep * 2;
    const turn = theme.durations.slow;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(hold),
        Animated.timing(v, { toValue: 1, duration: turn, useNativeDriver: native }),
        Animated.delay(hold),
        Animated.timing(v, { toValue: 0, duration: turn, useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [still, v, theme.durations.sweep, theme.durations.slow]);

  const face: ViewStyle = {
    position: "absolute",
    top: 0,
    start: 0,
    end: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.radii.sm,
    backfaceVisibility: "hidden",
  };
  return (
    <DemoFrame style={{ alignItems: "center", justifyContent: "center", gap: 10 }}>
      <View style={{ width: 176, height: 34 }}>
        <Animated.View
          style={[
            face,
            {
              borderWidth: 1,
              borderColor: theme.colors.lineHi,
              backgroundColor: theme.colors.panel2,
              opacity: v.interpolate({
                inputRange: [0, 0.5, 0.5001, 1],
                outputRange: [1, 1, 0, 0],
              }),
              transform: [
                { perspective: 600 },
                { rotateX: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) },
              ],
            },
          ]}
        >
          <Text size={12.5} weight={700} tone="muted" numberOfLines={1}>
            {t("underReview")}
          </Text>
        </Animated.View>
        {still ? null : (
          <Animated.View
            style={[
              face,
              {
                backgroundColor: theme.colors.red,
                boxShadow: theme.shadows.chip,
                opacity: v.interpolate({
                  inputRange: [0, 0.5, 0.5001, 1],
                  outputRange: [0, 0, 1, 1],
                }),
                transform: [
                  { perspective: 600 },
                  {
                    rotateX: v.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["-180deg", "0deg"],
                    }),
                  },
                ],
              },
            ]}
          >
            <Text size={12.5} weight={700} tone="onRed" numberOfLines={1}>
              {t("corroborated")}
            </Text>
          </Animated.View>
        )}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
        <Chip label={t("count")} variant="neutral" size="sm" />
        <Chip label={t("privateEvidence")} variant="neutral" size="sm" icon="lock" />
      </View>
    </DemoFrame>
  );
}

/** Each step's demo (a step without one here would be a type error). */
export const DEMOS: Record<JourneyStepId, ComponentType> = {
  evidence: EvidenceDemo,
  ai: AiDemo,
  review: ReviewDemo,
  reply: ReplyDemo,
  public: PublicDemo,
};
