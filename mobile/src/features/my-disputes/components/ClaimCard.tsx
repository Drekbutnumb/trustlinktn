import { router, type Href } from "expo-router";
import { useEffect } from "react";
import { LayoutAnimation, Pressable, View } from "react-native";

import { Button, Card, Icon, Label, Skeleton, Text, tick } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { disputeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  eventKey,
  FACTS,
  initialsOf,
  lastEvents,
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
 * One of my disputes (the website's `DisputeRow`): who it is about, its type, its case number,
 * the time left when it waits for me, its title and where it stands. A tap unfolds it (as drawn):
 * its state and turn, the facts, both sides, the last events, the proofs and what to do now.
 */
export function ClaimCard({
  row,
  open,
  onToggle,
  detail,
  loadDetail,
  now,
  seenAll,
  typeWord,
}: {
  row: Row;
  open: boolean;
  onToggle: () => void;
  detail: DetailState | undefined;
  loadDetail: (claimId: string) => void;
  now: number;
  seenAll: boolean;
  typeWord: (code: string | null | undefined) => string | null;
}) {
  const t = useTranslations("myDisputes");
  const format = useFormatter();
  const theme = useTheme();
  const { claim, todo } = row;
  const due = todo?.deadline ?? null;
  const left = timeLeft(due, now);
  const who = whoOf(row);
  const moved = claim.moved && !seenAll;
  const where = todo ? t(`todo.${todo.kind}`) : t(`status.${statusKey(claim.status)}`);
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
            {moved ? (
              <View
                accessibilityLabel={t("movedDot")}
                style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.red }}
              />
            ) : null}
            <Text size={12.5} tone="muted">
              {claim.type ? typeWord(claim.type) : t("untyped")}
            </Text>
            <Text size={12.5} tone="muted">
              · {row.mine ? t("byMe") : t("aboutMe")}
            </Text>
            {row.mine && claim.target?.name ? (
              // who it is about: a store or a company (a person is never named in a list)
              <Text size={12.5} weight={700} numberOfLines={1}>
                · {claim.target.name}
              </Text>
            ) : null}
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
              {where}
              {before}
            </Text>
          </View>
        </View>
        <View style={{ paddingTop: 8, transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Icon name="chevronDown" size={18} tone="muted" />
        </View>
      </Pressable>
      {open ? (
        <ClaimDetails
          claimId={claim.id}
          mine={row.mine}
          detail={detail}
          loadDetail={loadDetail}
          now={now}
          format={format}
          typeWord={typeWord}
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
  now,
  format,
  typeWord,
}: {
  claimId: string;
  mine: boolean;
  detail: DetailState | undefined;
  loadDetail: (claimId: string) => void;
  now: number;
  format: Format;
  typeWord: (code: string | null | undefined) => string | null;
}) {
  const t = useTranslations("myDisputes.row");
  const tiers = useTranslations("myDisputes.followed.state");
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
    type: d.type ? (typeWord(d.type) ?? d.type) : "—",
    number: d.case_number ?? "—",
  };
  const cell = {
    borderColor: theme.colors.line2,
    paddingHorizontal: 12,
    paddingVertical: 8,
  } as const;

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

      {turn?.can_write && turn.deadline ? (
        <View
          style={{
            gap: 8,
            padding: 12,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.accLine,
            backgroundColor: theme.colors.accBg,
          }}
        >
          <Text caps weight={700} tone="redText">
            {t("yourTurn")}
          </Text>
          <Text size={13.5}>
            {t("replyBefore", {
              date: format.dateTime(new Date(turn.deadline), {
                weekday: "short",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }),
            })}
          </Text>
          <Button label={t("reply")} block onPress={open} testID="my-dispute-reply" />
        </View>
      ) : (
        <Button
          label={t("openDispute")}
          variant="outline"
          block
          onPress={open}
          testID="my-dispute-open"
        />
      )}
      {mine ? null : (
        <Text size={12} tone="muted">
          {t("aboutYouNote")}
        </Text>
      )}
    </View>
  );
}
