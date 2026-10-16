import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { LayoutAnimation, View, Pressable } from "react-native";

import { Button, Card, Icon, Label, Skeleton, Text, tick } from "@/components/ui";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  eventKey,
  FACTS,
  initialsOf,
  lastEvents,
  nextStepOf,
  nextWords,
  otherRole,
  proofsOf,
  sideCounts,
  STATE_LOOKS,
  statusKey,
  timeLeft,
  turnSpan,
  turnsUsed,
  whoOf,
  type FactId,
  type NextStep,
  type Row,
} from "../data";
import type { DetailState } from "../hooks";

type Format = ReturnType<typeof useFormatter>;

/** Fold or unfold with the theme's motion (none when the reader asked for less) and a light tick. */
export function useFoldMotion() {
  const t = useTheme();
  return () => {
    if (!t.reducedMotion) {
      LayoutAnimation.configureNext(
        LayoutAnimation.create(
          t.durations.base,
          LayoutAnimation.Types.easeInEaseOut,
          LayoutAnimation.Properties.opacity,
        ),
      );
    }
    tick();
  };
}

/**
 * One of my disputes (the website's `DisputeRow`): who it is about first (bold), who filed it, its
 * case number, its title, then the time left when it waits for me, its type and where it stands. A tap unfolds it (as drawn):
 * its state and turn, the facts, both sides, the last events, the proofs and what comes next with
 * its buttons (Répliquer / Répondre / Ajouter la preuve, Accepter / Refuser).
 */
export function ClaimCard({
  row,
  open,
  unread,
  onToggle,
  detail,
  loadDetail,
  onAnswer,
  now,
}: {
  row: Row;
  open: boolean;
  /** Its "moved" dot. */
  unread: boolean;
  onToggle: () => void;
  detail: DetailState | undefined;
  loadDetail: (claimId: string) => void;
  onAnswer: (claimId: string, resolutionId: string, accept: boolean) => Promise<void>;
  now: number;
}) {
  const t = useTranslations("myDisputes");
  const format = useFormatter();
  const lookups = useLookupWords();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const { claim, todo } = row;
  const due = todo?.deadline ?? null;
  const left = timeLeft(due, now);
  const who = whoOf(row);
  const where = todo ? t(`todo.${todo.kind}` as never) : t(`status.${statusKey(claim.status)}`);
  const before = due
    ? ` · ${t("before", { date: format.dateTime(new Date(due), { weekday: "short", day: "numeric", month: "short" }) })}`
    : "";

  return (
    <Card
      padded={false}
      accent={todo ? "red" : undefined}
      style={{ marginTop: 8, borderColor: open ? theme.colors.lineHi : theme.colors.line }}
      testID="my-dispute-row"
    >
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityHint={open ? t("row.less") : t("row.more")}
        onPress={onToggle}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 12,
          paddingVertical: 12,
          paddingHorizontal: 14,
          minHeight: 64,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <View
          style={{
            width: 36,
            height: 36,
            marginTop: 2,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.panel2,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text face="mono" weight={700} size={11}>
            {who ? initialsOf(who) : "·"}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              columnGap: 6,
              rowGap: 2,
            }}
          >
            {unread ? (
              <View
                accessibilityLabel={t("movedDot")}
                testID="my-dispute-dot"
                style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.red }}
              />
            ) : null}
            {who ? (
              // who it is about first: a store or a company (a person is never named in a list)
              <Text size={13.5} weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>
                {who}
              </Text>
            ) : null}
            <Text size={12.5} tone="muted">
              {who ? "· " : ""}
              {row.mine ? t("byMe") : t("aboutMe")}
            </Text>
            {claim.case_number ? (
              <Text face="mono" size={12} tone="muted">
                · {claim.case_number}
              </Text>
            ) : null}
          </View>
          <Text weight={700} size={15.5} numberOfLines={3}>
            {claim.title}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            {left ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  height: 24,
                  paddingHorizontal: 8,
                  borderRadius: theme.radii.xs,
                  backgroundColor: theme.colors.warnBg,
                }}
              >
                <Icon name="clock" size={12} strokeWidth={2.4} tone="warnText" />
                <Text face="mono" weight={700} size={11.5} tone="warnText">
                  {t("left", { d: left.d, h: left.h })}
                </Text>
              </View>
            ) : null}
            <Text size={13} tone="textSoft" style={{ flexShrink: 1 }}>
              <Text size={13} tone="muted">
                {`${claim.type ? (lookups.type(claim.type) ?? claim.type) : t("untyped")} · `}
              </Text>
              {where}
              {before}
            </Text>
          </View>
        </View>
        {/* the chevron points to the end, and down once the row is unfolded */}
        <View
          style={{
            paddingTop: 8,
            transform: [{ rotate: open ? (rtl ? "-90deg" : "90deg") : "0deg" }],
          }}
        >
          <Icon name="chevronRight" size={18} tone="muted" />
        </View>
      </Pressable>
      {open ? (
        <ClaimDetails
          claimId={claim.id}
          mine={row.mine}
          detail={detail}
          loadDetail={loadDetail}
          onAnswer={onAnswer}
          now={now}
          format={format}
        />
      ) : null}
    </Card>
  );
}

/** The unfolded row (the website's `RowDetails`), read when unfolded (`GET /claims/{id}`). */
function ClaimDetails({
  claimId,
  mine,
  detail,
  loadDetail,
  onAnswer,
  now,
  format,
}: {
  claimId: string;
  mine: boolean;
  detail: DetailState | undefined;
  loadDetail: (claimId: string) => void;
  onAnswer: (claimId: string, resolutionId: string, accept: boolean) => Promise<void>;
  now: number;
  format: Format;
}) {
  const t = useTranslations("myDisputes.row");
  const tiers = useTranslations("myDisputes.followed.state");
  const lookups = useLookupWords();
  const theme = useTheme();

  useEffect(() => {
    if (!detail) loadDetail(claimId);
  }, [claimId, detail, loadDetail]);

  const box = {
    borderTopWidth: 1,
    borderTopColor: theme.colors.line2,
    padding: 14,
    gap: 12,
  } as const;
  const open = () => router.push(disputeHref(claimId) as Href);

  if (!detail) {
    return (
      <View style={box}>
        <Skeleton height={96} radius={theme.radii.md} />
      </View>
    );
  }
  if (detail === "error") {
    return (
      <View style={box}>
        <Button label={t("openDispute")} variant="outline" block onPress={open} />
      </View>
    );
  }

  const d = detail;
  const me = d.viewer_role;
  const entries = d.entries ?? [];
  const other = otherRole(me);
  const proofs = proofsOf(entries);
  const turn = d.turn;
  const span = turnSpan(turn, now);
  const date = (v: string) => format.dateTime(new Date(v), { day: "2-digit", month: "2-digit" });
  const state = d.public_state ?? null;
  const look = state ? STATE_LOOKS[state] : null;
  const facts: Record<FactId, string> = {
    amount: d.amount ? `${d.amount} ${d.currency ?? "DT"}` : "—",
    date: d.incident_date ? date(d.incident_date) : "—",
    type: d.type ? (lookups.type(d.type) ?? d.type) : "—",
    number: d.case_number ?? "—",
  };
  const cell = {
    borderColor: theme.colors.line2,
    paddingHorizontal: 12,
    paddingVertical: 8,
  } as const;
  const resolution = d.open_resolution;

  return (
    <View style={box} testID="my-dispute-details">
      {span != null ? (
        <View
          style={{
            height: 4,
            borderRadius: theme.radii.bar,
            backgroundColor: theme.colors.panel2,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              height: 4,
              width: `${Math.round(span * 100)}%`,
              backgroundColor: theme.colors.red,
            }}
          />
        </View>
      ) : null}

      {state || turn ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          {state && look ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                height: 26,
                paddingHorizontal: 8,
                borderRadius: theme.radii.xs,
                borderWidth: 1,
                borderStyle: look.dashed ? "dashed" : "solid",
                borderColor: look.dashed ? theme.colors.lineHi : theme.colors[look.tone],
              }}
            >
              <Icon name={look.icon} size={13} tone={look.tone} />
              <Text size={12} weight={700} tone={look.dashed ? "muted" : "text"}>
                {tiers(state)}
              </Text>
            </View>
          ) : null}
          {turn ? (
            <Text face="mono" size={12} tone="muted">
              {t("turn", { n: turnsUsed(turn, me), of: turn.turns_per_side ?? 0 })}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          borderWidth: 1,
          borderColor: theme.colors.line2,
          borderRadius: theme.radii.md,
          overflow: "hidden",
        }}
      >
        {FACTS.map((k, i) => (
          <View
            key={k}
            style={[
              cell,
              { width: "50%", borderTopWidth: i > 1 ? 1 : 0, borderStartWidth: i % 2 ? 1 : 0 },
            ]}
          >
            <Label size={10}>{t(`facts.${k}`)}</Label>
            <Text face="mono" weight={700} size={13} numberOfLines={2}>
              {facts[k]}
            </Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {(
          [
            ["you", me],
            ["other", other],
          ] as const
        ).map(([k, role]) => {
          const c = sideCounts(entries, role);
          return (
            <View
              key={k}
              style={[cell, { flex: 1, borderWidth: 1, borderRadius: theme.radii.md, gap: 2 }]}
            >
              <Text weight={700} size={13} tone={k === "you" ? "redText" : "stepBlue"}>
                {t(`sides.${k}`)}
              </Text>
              <Text size={12.5} tone="muted">
                {t("sides.counts", { n: c.n, p: c.p })}
              </Text>
            </View>
          );
        })}
      </View>

      {entries.length ? (
        <View style={{ gap: 4 }}>
          <Label size={10.5}>{t("events")}</Label>
          {lastEvents(entries).map((e) => (
            <View key={e.id} style={{ flexDirection: "row", gap: 10 }}>
              <Text face="mono" size={12.5} tone="muted">
                {date(e.created_at)}
              </Text>
              <Text size={12.5} style={{ flex: 1 }}>
                {t(eventKey(e.role, me), { p: e.evidence?.length ?? 0 })}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {proofs.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <Label size={10.5}>{t("proofs", { n: proofs.length })}</Label>
          {proofs.slice(0, 8).map((p, i) => (
            <View
              key={p.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                height: 28,
                paddingHorizontal: 7,
                borderRadius: theme.radii.sm,
                borderWidth: 1,
                borderColor: theme.colors.line,
              }}
            >
              <Text face="mono" size={10.5}>
                P{i + 1}
              </Text>
              <Icon
                name={p.mime?.startsWith("image/") ? "image" : "clipboard"}
                size={12}
                tone="muted"
              />
            </View>
          ))}
        </View>
      ) : null}

      <NextBox
        step={nextStepOf(d)}
        format={format}
        onOpen={open}
        onAnswer={
          resolution?.can_answer ? (accept) => onAnswer(claimId, resolution.id, accept) : null
        }
      />
      {mine ? null : (
        <Text size={12} tone="muted">
          {t("aboutYouNote")}
        </Text>
      )}
    </View>
  );
}

/**
 * "What comes next" (drawing disputes-desktop, website `NextBox`): who acts and until when, with
 * its buttons. The button opens the dispute on what to write; without one, "Ouvrir le litige".
 */
function NextBox({
  step,
  format,
  onOpen,
  onAnswer,
}: {
  step: NextStep;
  format: Format;
  onOpen: () => void;
  onAnswer: ((accept: boolean) => Promise<void>) | null;
}) {
  const t = useTranslations("myDisputes.row");
  const lookups = useLookupWords();
  const theme = useTheme();
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [failed, setFailed] = useState(false);
  const words = nextWords(step);
  const values = {
    date: step.until
      ? format.dateTime(new Date(step.until), {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "",
    outcome: lookups.outcome(step.outcome) ?? step.outcome ?? "",
  };
  const answer = async (accept: boolean) => {
    if (!onAnswer || busy) return;
    setBusy(accept ? "accept" : "decline");
    setFailed(false);
    try {
      await onAnswer(accept);
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };
  const deal = step.deal && onAnswer;
  return (
    <View style={{ gap: 10 }}>
      <View
        testID="my-dispute-next"
        style={{
          gap: 10,
          padding: 12,
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: step.tone === "yours" ? theme.colors.accLine : theme.colors.line,
          backgroundColor: theme.colors.input,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              borderWidth: 1.5,
              borderColor: theme.colors[words.tone],
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name={words.icon} size={16} tone={words.tone} strokeWidth={2.3} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text face="mono" weight={600} size={10.5} tone={words.tone} caps>
              {t(words.kicker)}
            </Text>
            {step.tone === "ending" ? (
              <Text face="display" weight={700} size={18}>
                {t(words.text as never, values as never)}
              </Text>
            ) : (
              <Text size={13.5} lineHeight={20} tone="textSoft">
                {t(words.text as never, values as never)}
              </Text>
            )}
          </View>
        </View>
        {deal ? (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button
                label={t("accept")}
                block
                loading={busy === "accept"}
                disabled={busy !== null}
                onPress={() => void answer(true)}
                testID="my-dispute-accept"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label={t("decline")}
                variant="outline"
                block
                loading={busy === "decline"}
                disabled={busy !== null}
                onPress={() => void answer(false)}
                testID="my-dispute-decline"
              />
            </View>
          </View>
        ) : null}
        {words.cta ? (
          <Button label={t(words.cta)} block onPress={onOpen} testID="my-dispute-reply" />
        ) : null}
        {failed ? (
          <Text size={12.5} tone="redText" accessibilityRole="alert">
            {t("failed")}
          </Text>
        ) : null}
      </View>
      {words.cta ? null : (
        <Button
          label={t("openDispute")}
          variant="outline"
          block
          onPress={onOpen}
          testID="my-dispute-open"
        />
      )}
    </View>
  );
}
