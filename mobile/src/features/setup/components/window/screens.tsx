/**
 * The screens of the verification sheet (website components/window/*Screen.tsx, drawing
 * start-desktop `w.*`): the code to publish, the reading, the code not found (a screenshot from
 * the phone's photos), the e-mail code of a store born here, the seal, and the states the page's
 * hero shows too (a moderator looking, a page already verified, a refusal, a code to renew).
 */
import { Image } from "expo-image";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Linking, Pressable, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { Seal } from "@/components/brand";
import { animatedSpring, Button, Icon, Kicker, SPRINGS, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  PLACES,
  READS,
  STATUS_STEPS,
  WINDOW_ICONS,
  ALREADY_VERIFIED,
  type PlaceId,
} from "../../web/components/window/data";
import { useNow } from "../../web/components/window/useNow";
import { codeTime, sizeParts, type WindowKind } from "../../web/components/window/view";
import { UNLOCKS } from "../../web/data";
import type { NativeLimits } from "../../web/types";
import type { PickedShot } from "../../hooks/useVerifyFlow";
import { Notice, StoreLogo } from "../parts";
import { RefusalAppeal } from "../RefusalAppeal";
import { CodeBoxes } from "./CodeBoxes";

/** Handles and codes keep their own direction inside an Arabic sentence. */
const strong = (chunks: ReactNode) => (
  <Text weight={700} size={14.5}>
    {chunks}
  </Text>
);
const ltr = (chunks: ReactNode) => (
  <Text face="mono" weight={600} size={14}>
    {chunks}
  </Text>
);

function Tick({ size = 13 }: { size?: number }) {
  return <Icon name="check" size={size} tone="green" strokeWidth={3} />;
}

/* ---------------------------------------------------------------- code */

/** Ring of the drawing: r = 21 in a 52 x 52 box, 5 px stroke. */
const RING_R = 21;
const RING_LENGTH = 2 * Math.PI * RING_R;

export function CodeScreen({
  pageText,
  platform,
  pageUrl,
  code,
  expiresAt,
  copied,
  onCopy,
  place,
  onPlace,
}: {
  pageText: string;
  platform: string;
  pageUrl: string | null;
  code: string;
  expiresAt: string | null | undefined;
  copied: boolean;
  onCopy: () => void;
  place: PlaceId;
  onPlace: (place: PlaceId) => void;
}) {
  const t = useTheme();
  const tr = useTranslations("setup.window");
  const ta = useTranslations("app.setup");
  const now = useNow(30_000);
  const time = codeTime(expiresAt, now);
  const dash = (time?.ratio ?? 0) * RING_LENGTH;

  return (
    <View style={{ gap: 14 }} testID="screen-code">
      <Text tone="muted" size={14.5} lineHeight={22}>
        {tr.rich("code.intro", { page: pageText, strong })}
      </Text>

      {/* the ticket: the stub, the code, Copier, the 48 h ring */}
      <View
        style={{
          flexDirection: "row",
          borderRadius: t.radii.xl,
          borderWidth: 1,
          borderColor: t.colors.lineHi,
          backgroundColor: t.colors.input,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: 40,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.colors.panel,
            borderEndWidth: 1.5,
            borderStyle: "dashed",
            borderColor: t.colors.lineHi,
          }}
        >
          <Text
            face="mono"
            weight={600}
            size={10.5}
            tone="stepAmber"
            style={{
              letterSpacing: 3,
              transform: [{ rotate: "-90deg" }],
              width: 80,
              textAlign: "center",
            }}
          >
            {tr("code.stub")}
          </Text>
        </View>
        <View style={{ flex: 1, padding: 14, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text
              testID="ownership-code"
              face="mono"
              weight={600}
              size={26}
              style={{ flex: 1, letterSpacing: 2 }}
              numberOfLines={1}
              adjustsFontSizeToFit
              selectable
            >
              {code}
            </Text>
            <Button
              size="sm"
              variant="outline"
              label={copied ? tr("code.copied") : tr("code.copy")}
              icon={copied ? "check" : "copy"}
              onPress={onCopy}
            />
          </View>
          {time ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
              <Svg width={40} height={40} viewBox="0 0 52 52">
                <Circle
                  cx={26}
                  cy={26}
                  r={RING_R}
                  fill="none"
                  stroke={t.colors.lineHi}
                  strokeWidth={5}
                />
                <Circle
                  cx={26}
                  cy={26}
                  r={RING_R}
                  fill="none"
                  stroke={t.colors.stepAmber}
                  strokeWidth={5}
                  strokeLinecap="round"
                  strokeDasharray={`${dash.toFixed(1)} ${RING_LENGTH.toFixed(1)}`}
                  transform="rotate(-90 26 26)"
                />
              </Svg>
              <View>
                <Text face="mono" weight={700} size={14}>
                  {tr("code.ttl", { hours: String(time.hours), minutes: time.minutes })}
                </Text>
                <Text size={11.5} tone="muted">
                  {tr("code.valid")}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      </View>

      {pageUrl ? (
        <Button
          variant="secondary"
          icon="link"
          block
          label={ta("openPage", { platform })}
          onPress={() => void Linking.openURL(pageUrl).catch(() => undefined)}
        />
      ) : null}

      <Kicker>{tr("code.where")}</Kicker>
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {PLACES.map((id) => {
          const on = place === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              aria-checked={on}
              onPress={() => onPlace(id)}
              style={{
                minHeight: 56,
                padding: 12,
                gap: 3,
                borderRadius: t.radii.lg,
                borderWidth: 1,
                borderColor: on ? t.colors.text : t.colors.line,
                backgroundColor: on ? t.colors.panel2 : "transparent",
                borderBottomWidth: on ? 3 : 1,
                borderBottomColor: on ? t.colors.stepAmber : t.colors.line,
              }}
            >
              <Text weight={700} size={14}>
                {tr(`places.${id}.title`)}
              </Text>
              <Text size={12.5} tone="muted">
                {tr(`places.${id}.text`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Notice icon={WINDOW_ICONS.note} tone="muted" dashed={false}>
        <Text size={12.5} tone="muted" lineHeight={18}>
          {tr("code.note")}
        </Text>
      </Notice>
    </View>
  );
}

/* ---------------------------------------------------------------- checking */

export function CheckingScreen({ pageText, code }: { pageText: string; code: string }) {
  const t = useTheme();
  const tr = useTranslations("setup.window.checking");
  const [fades] = useState(() => READS.map(() => new Animated.Value(t.reducedMotion ? 1 : 0)));
  useEffect(() => {
    if (t.reducedMotion) return;
    Animated.stagger(
      700,
      fades.map((v) =>
        Animated.timing(v, { toValue: 1, duration: t.durations.base, useNativeDriver: true }),
      ),
    ).start();
  }, [fades, t.reducedMotion, t.durations.base]);
  return (
    <View style={{ gap: 12, paddingTop: 6 }} testID="screen-checking">
      <Text face="display" weight={700} size={22}>
        {tr("title")}
      </Text>
      <Text tone="muted" size={14.5} lineHeight={22}>
        {tr.rich("text", { page: pageText, code, ltr })}
      </Text>
      <View style={{ gap: 10, marginTop: 6 }}>
        {READS.map((read, i) => (
          <Animated.View
            key={read.id}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, opacity: fades[i] }}
          >
            <Tick />
            <Text size={13.5} style={{ flex: 1 }}>
              {tr.rich(`reads.${read.id}`, { code, ltr })}
            </Text>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- not found */

export function NotFoundScreen({
  shot,
  sending,
  progress,
  maxMb,
  onPick,
  onDrop,
}: {
  shot: PickedShot | null;
  sending: boolean;
  progress: number;
  maxMb: number;
  onPick: () => void;
  onDrop: () => void;
}) {
  const t = useTheme();
  const tr = useTranslations("setup.window");
  const format = useFormatter();
  return (
    <View style={{ gap: 12 }} testID="screen-notfound">
      <Notice icon={WINDOW_ICONS.notFound}>
        <Text weight={700} size={14}>
          {tr("notfound.strong")}
        </Text>
        <Text tone="muted" size={13.5} lineHeight={20}>
          {tr("notfound.text")}
        </Text>
      </Notice>
      <Kicker>{tr("notfound.private")}</Kicker>
      <Text tone="muted" size={13.5} lineHeight={20}>
        {tr("notfound.shotText")}
      </Text>
      {!shot ? (
        <Pressable
          testID="shot-import"
          accessibilityRole="button"
          onPress={onPick}
          style={({ pressed }) => ({
            minHeight: 92,
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
            borderRadius: t.radii.strip,
            borderWidth: 1.5,
            borderStyle: "dashed",
            borderColor: pressed ? t.colors.text : t.colors.lineHi,
          })}
        >
          <Icon name={WINDOW_ICONS.shot} size={20} tone="muted" />
          <Text weight={700} size={13} tone="muted">
            {tr("shot.import")}
          </Text>
          <Text size={12} tone="faint">
            {tr("shot.formats", { max: format.number(maxMb) })}
          </Text>
        </Pressable>
      ) : (
        <ShotRow shot={shot} sending={sending} progress={progress} onDrop={onDrop} />
      )}
    </View>
  );
}

function ShotRow({
  shot,
  sending,
  progress,
  onDrop,
}: {
  shot: PickedShot;
  sending: boolean;
  progress: number;
  onDrop: () => void;
}) {
  const t = useTheme();
  const tr = useTranslations("setup.window.shot");
  const format = useFormatter();
  const parts = sizeParts(shot.size);
  const size = tr(parts.unit, { size: format.number(parts.value, { maximumFractionDigits: 1 }) });
  return (
    <View
      testID="shot-picked"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 10,
        borderRadius: t.radii.strip,
        borderWidth: 1.5,
        borderColor: t.colors.green,
      }}
    >
      <Image
        source={{ uri: shot.uri }}
        contentFit="cover"
        style={{
          width: 56,
          height: 56,
          borderRadius: t.radii.md,
          backgroundColor: t.colors.panel2,
        }}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={700} size={13.5} numberOfLines={1}>
          {shot.name}
        </Text>
        <Text size={12} tone="muted" accessibilityLiveRegion="polite">
          {sending
            ? tr("sending", { size, percent: Math.round(progress * 100) })
            : tr("ready", { size })}
        </Text>
        {sending ? (
          <View
            style={{
              height: 3,
              borderRadius: 2,
              backgroundColor: t.colors.line2,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                height: 3,
                width: `${Math.round(progress * 100)}%`,
                backgroundColor: t.colors.green,
              }}
            />
          </View>
        ) : null}
      </View>
      <Button size="sm" variant="subtle" label={tr("remove")} onPress={onDrop} disabled={sending} />
    </View>
  );
}

/* ---------------------------------------------------------------- mail */

export function MailScreen({
  emailHint,
  name,
  code,
  onCode,
  onComplete,
  checking,
  invalid,
  resent,
  resending,
  onResend,
}: {
  emailHint: string | null | undefined;
  name: string;
  code: string;
  onCode: (code: string) => void;
  onComplete: (code: string) => void;
  checking: boolean;
  invalid: boolean;
  resent: boolean;
  resending: boolean;
  onResend: () => void;
}) {
  const t = useTheme();
  const tr = useTranslations("setup.window.mail");
  return (
    <View style={{ gap: 14 }} testID="screen-mail">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View
          style={{
            width: 56,
            height: 44,
            borderRadius: t.radii.sm,
            borderWidth: 1.5,
            borderColor: t.colors.stepBlue,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="mail" size={22} tone="stepBlue" />
        </View>
        <Text tone="muted" size={14.5} lineHeight={22} style={{ flex: 1 }}>
          {emailHint ? tr.rich("text", { email: emailHint, strong: ltr }) : tr("textNoHint")}
        </Text>
      </View>
      <CodeBoxes
        value={code}
        onChange={onCode}
        onComplete={onComplete}
        readOnly={checking}
        invalid={invalid}
      />
      <View style={{ alignItems: "flex-end" }}>
        <Button
          size="sm"
          variant="ghost"
          label={resent ? tr("resent") : tr("resend")}
          loading={resending}
          onPress={onResend}
        />
      </View>
      <Kicker>{tr("pre")}</Kicker>
      {ALREADY_VERIFIED.map((id) => (
        <View key={id} style={{ flexDirection: "row", gap: 9 }}>
          <View style={{ paddingTop: 3 }}>
            <Tick />
          </View>
          <View style={{ flex: 1 }}>
            <Text weight={700} size={13.5}>
              {tr(`preItems.${id}.title`, { name })}
            </Text>
            <Text size={13} tone="muted">
              {tr(`preItems.${id}.text`)}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/* ---------------------------------------------------------------- done */

export function DoneScreen({
  kind,
  name,
  logoUrl,
  limits,
}: {
  kind: WindowKind;
  name: string;
  logoUrl: string | null | undefined;
  limits: NativeLimits | null;
}) {
  const t = useTheme();
  const tr = useTranslations("setup.window");
  const here = kind === "here";
  return (
    <View style={{ gap: 14 }} testID="screen-done">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Seal size={104} text={tr("done.seal")} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text face="display" weight={700} size={21} lineHeight={25}>
            {tr(here ? "done.title.here" : "done.title.page", { name })}
          </Text>
        </View>
      </View>
      <Text tone="muted" size={14} lineHeight={21}>
        {tr(here ? "done.text.here" : "done.text.page")}
      </Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          padding: 13,
          borderRadius: t.radii.lg,
          borderWidth: 1,
          borderColor: t.colors.lineHi,
        }}
      >
        <StoreLogo name={name} url={logoUrl} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text weight={700} size={14.5} numberOfLines={1}>
            {name}
          </Text>
          <Kicker>{tr("done.badge")}</Kicker>
        </View>
        <BadgeTag here={here} label={tr(here ? "done.tag.here" : "done.tag.page")} />
      </View>
      {here && limits ? (
        <Notice icon={WINDOW_ICONS.limits} tone="muted">
          <Text size={12.5} tone="muted" lineHeight={18}>
            {tr("done.limits", { ...limits })}
          </Text>
        </Notice>
      ) : null}
      <Kicker>{tr("done.unlocked")}</Kicker>
      <Unlocks words={(id) => tr(`unlocks.${id}`)} />
    </View>
  );
}

/** "Vérifiée" (a page elsewhere: the red check) or "Vérifiée sur TrustLinkTN" (dashed, rings). */
export function BadgeTag({ here, label }: { here: boolean; label: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 28,
        paddingStart: 8,
        paddingEnd: 10,
        borderRadius: 999,
        borderWidth: here ? 1.5 : 1,
        borderStyle: here ? "dashed" : "solid",
        borderColor: t.colors.lineHi,
        backgroundColor: here ? "transparent" : t.colors.panel2,
        flexShrink: 0,
      }}
    >
      <Icon
        name={here ? WINDOW_ICONS.tagHere : WINDOW_ICONS.tagPage}
        size={13}
        tone={here ? "muted" : "redText"}
        strokeWidth={2.4}
      />
      <Text weight={700} size={12} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** "DÉVERROUILLÉ" / "CE QUI S'OUVRE POUR VOUS": the chips that pop in one after another. */
export function Unlocks({ words }: { words: (id: (typeof UNLOCKS)[number]) => string }) {
  const t = useTheme();
  const [pops] = useState(() => UNLOCKS.map(() => new Animated.Value(t.reducedMotion ? 1 : 0)));
  useEffect(() => {
    if (t.reducedMotion) return;
    Animated.stagger(
      130,
      pops.map((v) =>
        // the motion language's spring: each settles, never bounces
        Animated.spring(v, { ...animatedSpring(SPRINGS.rise), toValue: 1, useNativeDriver: true }),
      ),
    ).start();
  }, [pops, t.reducedMotion]);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }} testID="unlocks">
      {UNLOCKS.map((id, i) => (
        <Animated.View
          key={id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 32,
            paddingHorizontal: 12,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: t.colors.line,
            opacity: pops[i],
            transform: [
              { scale: pops[i].interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
            ],
          }}
        >
          <Tick size={12} />
          <Text weight={700} size={12.5}>
            {words(id)}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

/* ---------------------------------------------------------------- the hero's states */

export type StatusView = "review" | "taken" | "refused" | "renew" | "start";

export function StatusScreen({
  view,
  reason,
  challengeId = null,
  onPage = false,
}: {
  view: StatusView;
  /** A moderator's reason (`refused_reason`). */
  reason?: string | null;
  /** The refused verification (`challenge_id`): "Faire appel" under the reason. */
  challengeId?: string | null;
  onPage?: boolean;
}) {
  const t = useTheme();
  const tr = useTranslations("setup.window");
  if (view === "review" || view === "taken") {
    const tone = view === "review" ? "stepBlue" : "warnText";
    const pageReview = view === "review" && onPage;
    return (
      <View style={{ gap: 12 }} testID={`screen-${view}`}>
        <Text tone="muted" size={14.5} lineHeight={22}>
          {pageReview ? tr("review.textPage") : tr(`${view}.text`)}
        </Text>
        {STATUS_STEPS[pageReview ? "reviewPage" : view].map((step) => (
          <View
            key={step.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 12,
              borderRadius: t.radii.strip,
              borderWidth: 1,
              borderColor: t.colors.line,
              backgroundColor: t.colors.input,
            }}
          >
            <Text face="mono" weight={700} size={12} tone={tone} style={{ width: 16 }}>
              {step.mark}
            </Text>
            <View style={{ flex: 1 }}>
              <Text weight={700} size={14}>
                {tr(`${view}.how.${step.id}.k`)}
              </Text>
              <Text size={12.5} tone="muted">
                {tr(`${view}.how.${step.id}.v`)}
              </Text>
            </View>
          </View>
        ))}
      </View>
    );
  }
  return (
    <View testID={`screen-${view}`}>
      <Notice icon={view === "refused" ? WINDOW_ICONS.taken : WINDOW_ICONS.review}>
        {view === "refused" ? (
          <>
            {reason ? (
              <Text weight={700} size={14}>
                {tr("refused.reason", { reason })}
              </Text>
            ) : null}
            <Text tone="muted" size={13.5}>
              {tr("refused.text")}
            </Text>
          </>
        ) : (
          <>
            <Text weight={700} size={14}>
              {tr(`renew.${view}.strong`)}
            </Text>
            <Text tone="muted" size={13.5}>
              {tr(`renew.${view}.text`)}
            </Text>
          </>
        )}
      </Notice>
      {view === "refused" ? (
        <View style={{ marginTop: 12 }}>
          <RefusalAppeal challengeId={challengeId} place="window" />
        </View>
      ) : null}
    </View>
  );
}
