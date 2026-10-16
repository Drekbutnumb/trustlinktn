/**
 * The band at the top of the dispute (website `Band`, drawing "the band"): the store, the title,
 * the status and the five steps, the public state, the clock, the deadline line, the reader's
 * actions (follow, save, share, Originaux / Vue publique), the fold, and the folded card.
 */
import { Pressable, View } from "react-native";

import { Button, Icon, Segmented, Text, type IconName } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { STATE_LOOK } from "../data";
import { bandNoteKey, countdownParts, ISO_DATE_TIME, partyOf, viewTagKey } from "../logic";
import { currentStep, STEPS } from "../web/data";
import { segmentsText, sideStats, type DeadlineLine } from "../web/rules";
import type { ThreadView } from "../web/types";
import { Facts, Ghost, K, StatusChip, Vr } from "./bits";

/** The folded card's next step (built by the page from `nextPlan`). */
export interface NextStep {
  key: "hidden" | "deal" | "yours" | "waiting" | "waitingModerator" | "ending";
  text: string;
  tone: keyof ThemeColors;
  icon: IconName;
  cta: { label: string; red: boolean; run: () => void } | null;
  deal: { accept: () => void; decline: () => void } | null;
  endingTitle?: string;
}

export interface BandProps {
  view: ThreadView;
  now: number;
  /** The band's edge colour (red for a party's own view, else the status colour). */
  edge: keyof ThemeColors;
  folded: boolean;
  onFold: (folded: boolean) => void;
  asPublic: boolean;
  onAsPublic: (asPublic: boolean) => void;
  deadline: DeadlineLine;
  /** Opens the share sheet (null: not public yet). */
  onShare: (() => void) | null;
  followed: boolean;
  onFollow: (() => void) | null;
  saved: boolean;
  onSave: (() => void) | null;
  next: NextStep;
}

export function Band(props: BandProps) {
  const { view, now, folded, onFold, asPublic, onAsPublic, deadline, next } = props;
  const t = useTranslations("dispute");
  const format = useFormatter();
  const theme = useTheme();
  const c = theme.colors;
  const party = partyOf(view.viewer);
  const hidden = view.state === "private" && view.viewer !== "reporter";
  const step = currentStep(view);
  const look = STATE_LOOK[view.state];
  const left = countdownParts(view.turn?.until ?? null, now);
  const clock = left ? t("band.countdown", left) : null;
  const title = hidden ? t("band.hiddenTitle") : segmentsText(view.title, t("mask.short"));
  const viewSwitch = party && view.state !== "private";
  const noteKey = bandNoteKey(view, asPublic);
  const longDate = (iso: string) =>
    format.dateTime(new Date(iso), {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  const deadlineValues: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(deadline?.values ?? {})) {
    deadlineValues[key] =
      typeof value === "string" && ISO_DATE_TIME.test(value) ? longDate(value) : value;
  }

  return (
    <View style={{ gap: 10 }}>
      <View
        testID="dispute-band"
        style={{
          borderWidth: 1,
          borderColor: c.lineHi,
          borderRadius: theme.radii.lg,
          backgroundColor: c.paper,
          overflow: "hidden",
        }}
      >
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            start: 0,
            top: 10,
            bottom: 10,
            width: 3,
            borderTopEndRadius: 3,
            borderBottomEndRadius: 3,
            backgroundColor: c[props.edge],
            zIndex: 1,
          }}
        />

        {/* row 1: who it is about, and the fold */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingVertical: 6,
            paddingStart: 14,
            paddingEnd: 6,
            backgroundColor: c.bandHead,
            borderBottomWidth: 1,
            borderBottomColor: c.line,
          }}
        >
          {view.target ? (
            <>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: theme.radii.sm,
                  backgroundColor: c.panel2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text face="display" weight={700} size={10.5}>
                  {view.target.initials}
                </Text>
              </View>
              <Text weight={700} size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
                {view.target.name}
              </Text>
              {view.target.verified ? (
                <View
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel={t("band.verifiedStore")}
                >
                  <Icon name="verify" size={14} tone="redText" strokeWidth={2.4} />
                </View>
              ) : null}
            </>
          ) : null}
          <View style={{ flex: 1 }} />
          <Pressable
            testID="dispute-fold"
            accessibilityRole="button"
            aria-expanded={!folded}
            accessibilityLabel={folded ? t("band.unfold") : t("band.fold")}
            onPress={() => onFold(!folded)}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: theme.radii.md,
              backgroundColor: pressed ? c.panel2 : "transparent",
            })}
          >
            <View style={{ transform: [{ rotate: folded ? "0deg" : "180deg" }] }}>
              <Icon name="chevronDown" size={18} strokeWidth={2.6} />
            </View>
          </Pressable>
        </View>

        <View
          style={{ paddingTop: 10, paddingBottom: 12, paddingStart: 14, paddingEnd: 12, gap: 10 }}
        >
          <Text face="display" weight={700} size={17} numberOfLines={3} accessibilityRole="header">
            {title}
          </Text>

          {/* where it stands: the status and the five steps */}
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <StatusChip status={view.status} testID="dispute-status" />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flexDirection: "row", gap: 4 }}>
                {STEPS.map((key, i) => (
                  <View
                    key={key}
                    style={{
                      width: 16,
                      height: 4,
                      borderRadius: theme.radii.bar,
                      backgroundColor: i < step ? c.text : i === step ? c[props.edge] : c.lineHi,
                    }}
                  />
                ))}
              </View>
              <Text size={12} weight={600} tone="muted">
                {step >= 5
                  ? t("band.done")
                  : t("band.stepLabel", { n: step + 1, name: t(`band.steps.${STEPS[step]}`) })}
              </Text>
            </View>
          </View>

          {/* the public state and the clock */}
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <View
              testID="dispute-state"
              accessibilityHint={t(`band.stateTitle.${view.state}`)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                height: 28,
                paddingHorizontal: 9,
                borderRadius: theme.radii.xs,
                borderWidth: 1,
                borderStyle: look.dashed ? "dashed" : "solid",
                borderColor: c[look.border],
              }}
            >
              <Icon name={look.icon} size={14} tone={look.iconTone} strokeWidth={2.4} />
              <Text size={12.5} weight={700} tone={look.textTone}>
                {t(`band.state.${view.state}`)}
              </Text>
            </View>
            {clock ? (
              <View
                testID="dispute-clock"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  height: 28,
                  paddingHorizontal: 9,
                  borderRadius: theme.radii.xs,
                  backgroundColor: c.warnBg,
                }}
              >
                <Icon name="clock" size={13} tone="warnText" strokeWidth={2.6} />
                <Text size={12.5} weight={700} tone="warnText">
                  {clock}
                </Text>
              </View>
            ) : null}
          </View>
          <Text size={12.5} tone="muted">
            {t(`band.stateTitle.${view.state}`)}
          </Text>
          {deadline ? (
            <Text size={13} tone="textSoft" testID="dispute-deadline">
              {t(`deadline.${deadline.key}`, deadlineValues)}
            </Text>
          ) : null}

          {/* the reader's actions */}
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            {props.onFollow && view.viewer === "public" && !hidden ? (
              <Ghost
                testID="dispute-follow"
                label={props.followed ? t("band.followed") : t("band.follow")}
                icon={props.followed ? "check" : undefined}
                pressed={props.followed}
                accessibilityLabel={t("band.followTitle")}
                onPress={props.onFollow}
              />
            ) : null}
            {props.onSave && view.viewer !== "guest" && !hidden ? (
              <Ghost
                testID="dispute-save"
                icon="bookmark"
                iconFill={props.saved}
                pressed={props.saved}
                accessibilityLabel={props.saved ? t("band.saved") : t("band.save")}
                onPress={props.onSave}
              />
            ) : null}
            {props.onShare ? (
              <Ghost
                testID="dispute-share"
                icon="share"
                accessibilityLabel={t("band.share")}
                onPress={props.onShare}
              />
            ) : null}
            <View style={{ flex: 1 }} />
            {viewSwitch ? (
              <Segmented
                testID="dispute-view-switch"
                options={[
                  { id: "originals", label: t("band.originals") },
                  { id: "public", label: t("band.publicView") },
                ]}
                value={asPublic ? "public" : "originals"}
                onChange={(id) => onAsPublic(id === "public")}
              />
            ) : (
              <View
                accessibilityHint={
                  party ? t("band.viewTitle.private") : t("band.viewTitle.outside")
                }
                style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40 }}
              >
                <Icon
                  name={party ? "padlock" : "eyeOff"}
                  size={13}
                  tone="muted"
                  strokeWidth={2.2}
                />
                <Text size={12} tone="muted">
                  {t(`band.viewTag.${viewTagKey(view)}`)}
                </Text>
              </View>
            )}
          </View>
        </View>

        {folded ? (
          <FoldedCard view={view} hidden={hidden} next={next} onUnfold={() => onFold(false)} />
        ) : null}
      </View>

      {noteKey && !folded ? (
        <View
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 7, marginHorizontal: 4 }}
        >
          <View style={{ marginTop: 2 }}>
            <Icon name="info" size={14} tone="muted" strokeWidth={2.2} />
          </View>
          <Text size={12.5} tone="muted" style={{ flex: 1 }}>
            {t(`band.note.${noteKey}`)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Folded: the top card alone says enough (facts, both sides, the last event, what comes next). */
function FoldedCard({
  view,
  hidden,
  next,
  onUnfold,
}: {
  view: ThreadView;
  hidden: boolean;
  next: NextStep;
  onUnfold: () => void;
}) {
  const t = useTranslations("dispute");
  const format = useFormatter();
  const theme = useTheme();
  const c = theme.colors;
  const stats = sideStats(view);
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" });
  const facts: [string, string][] = [
    [t("folded.type"), view.typeLabel ?? "—"],
    [t("folded.amount"), view.amount ? `${view.amount} ${view.currency}` : "—"],
    [t("folded.incident"), date(view.incidentDate)],
    [
      t("folded.case"),
      view.caseNumber
        ? t("folded.caseValue", { case: view.caseNumber, date: date(view.createdAt) })
        : "—",
    ],
  ];

  return (
    <View
      testID="dispute-folded"
      style={{
        marginHorizontal: 12,
        marginStart: 14,
        marginBottom: 12,
        paddingTop: 10,
        gap: 10,
        borderTopWidth: 1,
        borderTopColor: c.line2,
      }}
    >
      {!hidden ? (
        <>
          <Facts items={facts} />
          <View
            style={{
              flexDirection: "row",
              borderWidth: 1,
              borderColor: c.line2,
              borderRadius: theme.radii.tile,
            }}
          >
            {(["buyer", "seller"] as const).map((side, i) => {
              const s = stats[side];
              const name =
                side === "buyer"
                  ? view.viewer === "reporter"
                    ? t("sides.you")
                    : t("sides.buyer")
                  : (view.target?.name ?? "");
              return (
                <View
                  key={side}
                  style={{
                    flex: 1,
                    paddingVertical: 9,
                    paddingHorizontal: 12,
                    borderStartWidth: i === 1 ? 1 : 0,
                    borderColor: c.line2,
                    gap: 3,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <View
                      style={{
                        width: 14,
                        height: 3,
                        borderRadius: theme.radii.bar,
                        backgroundColor: c[side],
                      }}
                    />
                    <Text
                      size={13.5}
                      weight={700}
                      tone={side}
                      numberOfLines={1}
                      style={{ flexShrink: 1 }}
                    >
                      {name}
                    </Text>
                  </View>
                  <Text size={12} tone="muted" numberOfLines={2}>
                    {s.entries === 0 && side === "seller"
                      ? t("folded.noAnswer")
                      : t(side === "buyer" ? "folded.buyerSide" : "folded.sellerSide", {
                          entries: s.entries,
                          proofs: s.proofs,
                          when: s.last ? date(s.last) : "—",
                        })}
                  </Text>
                </View>
              );
            })}
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
              marginHorizontal: 2,
            }}
          >
            <K>{t("folded.lastEvent")}</K>
            <Vr height={12} />
            <Text size={12.5} tone="textSoft">
              {stats.lastEvent ? date(stats.lastEvent) : "—"}
            </Text>
            <View style={{ flex: 1 }} />
            <Text face="mono" size={11.5} tone="faint">
              {t("folded.summary", { entries: view.counts.entries, proofs: view.counts.proofs })}
            </Text>
          </View>
        </>
      ) : null}
      <View
        style={{
          gap: 10,
          padding: 12,
          borderRadius: theme.radii.tile,
          borderWidth: 1,
          borderColor: c.line,
          backgroundColor: c.input,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: c[next.tone],
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name={next.icon} size={17} tone={next.tone} strokeWidth={2.3} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <K tone={next.tone}>
              {next.key === "ending" ? next.text : t(`folded.next.${next.key}`)}
            </K>
            <Text size={13.5} tone="textSoft">
              {next.key === "ending" ? next.endingTitle : next.text}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {next.deal ? (
            <>
              <Button size="sm" label={t("folded.accept")} onPress={next.deal.accept} />
              <Button
                size="sm"
                variant="outline"
                label={t("folded.decline")}
                onPress={next.deal.decline}
              />
            </>
          ) : null}
          {next.cta ? (
            <Button
              size="sm"
              variant={next.cta.red ? "primary" : "outline"}
              label={next.cta.label}
              onPress={next.cta.run}
            />
          ) : null}
          <Button
            size="sm"
            variant="subtle"
            label={t("folded.openThread")}
            iconEnd="chevronDown"
            onPress={onUnfold}
            haptic={false}
          />
        </View>
      </View>
    </View>
  );
}
