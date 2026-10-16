/**
 * Restrictions et recours (website: RestrictionsSection; frontend-api-map 5.5; no drawing, built in
 * the look of the other sections): what limits her account now and before (kind, what it stops,
 * reason, dates, origin; never who decided), "Faire appel" on a restriction in force, and "Mes
 * recours": every appeal she made (a dispute's outcome, a refused store verification, a
 * restriction) with the answer of the moderator who decided it. Facts only. Phone touch: the
 * appeal opens in a sheet; pull to refresh reads both lists again.
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Card, Icon, Kicker, OutlineChip, Text } from "@/components/ui";
import { useReference } from "@/lib/api";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { disputeHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { sanctionState } from "../logic";
import { myAppeals, mySanctions, type MyAppeal, type MySanction } from "../web/api";
import { APPEAL_STATES, APPEAL_TARGETS, SANCTION_KINDS } from "../web/data";
import { activeKinds, appealTargetHref } from "../web/rules";
import { AppealSheet } from "./AppealSheet";
import { Loading, useLoad } from "./parts";

const known = <T extends readonly string[]>(list: T, code: string): code is T[number] =>
  (list as readonly string[]).includes(code);

export function RestrictionsSection() {
  const t = useTranslations("settings.restrictions");
  const sanctions = useLoad(mySanctions);
  const appeals = useLoad(myAppeals);
  const { data: reference } = useReference();
  const [appealing, setAppealing] = useState<MySanction | null>(null);
  const windowDays = Number(
    (reference?.limits as Record<string, unknown> | undefined)?.appeal_window_days ?? 0,
  );
  // a failed read shows as empty, as on the website
  const rows = sanctions.data ?? (sanctions.error ? [] : null);
  const mine = appeals.data ?? (appeals.error ? [] : null);
  if (!rows) return <Loading rows={4} />;
  const kinds = activeKinds(rows);
  const kindName = (k: string) => (known(SANCTION_KINDS, k) ? t(`kinds.${k}.k`) : k);

  return (
    <View style={{ gap: 14 }} testID="restrictions-section">
      {kinds.length ? <LimitedBand kinds={kinds} /> : <NoLimits />}

      <View style={{ gap: 10 }}>
        <Kicker tone="text" header>
          {t("listK")}
        </Kicker>
        {rows.length === 0 ? (
          <Text size={13} tone="muted">
            {t("listNone")}
          </Text>
        ) : null}
        {rows.map((s) => (
          <SanctionCard key={s.id} s={s} onAppeal={() => setAppealing(s)} />
        ))}
        <Text size={12} tone="faint">
          {windowDays > 0 ? t("window", { n: windowDays }) : t("windowSanction")}
        </Text>
      </View>

      <View style={{ gap: 10 }}>
        <Kicker tone="text" header>
          {t("appealsK")}
        </Kicker>
        {mine && mine.length === 0 ? (
          <Text size={13} tone="muted">
            {t("appealsNone")}
          </Text>
        ) : null}
        <View style={{ gap: 10 }} testID="my-appeals">
          {(mine ?? []).map((a) => (
            <AppealCard key={a.id} a={a} />
          ))}
        </View>
      </View>

      <AppealSheet
        target="sanction"
        id={appealing?.id ?? null}
        title={appealing ? kindName(appealing.kind) : ""}
        onClose={() => setAppealing(null)}
        onDone={() => {
          setAppealing(null);
          sanctions.reload();
          appeals.reload();
        }}
      />
    </View>
  );
}

/** The band of a limited account: what each restriction in force stops, what she can still do. */
function LimitedBand({ kinds }: { kinds: string[] }) {
  const t = useTranslations("settings.restrictions");
  const theme = useTheme();
  return (
    <View
      testID="limited-account"
      accessibilityRole="summary"
      style={{
        gap: 8,
        padding: 14,
        borderRadius: theme.radii.md,
        borderWidth: 1.5,
        borderStyle: "dashed",
        borderColor: theme.colors.warnText,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="alert" size={16} tone="warnText" />
        <Text weight={700} size={15} tone="warnText" style={{ flex: 1 }}>
          {t("limited.k")}
        </Text>
      </View>
      {kinds.map((k) => (
        <Text key={k} size={13.5} lineHeight={19}>
          <Text size={13.5} weight={700}>
            {known(SANCTION_KINDS, k) ? t(`kinds.${k}.k`) : k}
          </Text>
          {known(SANCTION_KINDS, k) ? ` · ${t(`kinds.${k}.stops`)}` : ""}
        </Text>
      ))}
      <Text size={13} tone="muted" lineHeight={18}>
        {t("limited.still")}
      </Text>
    </View>
  );
}

function NoLimits() {
  const t = useTranslations("settings.restrictions");
  return (
    <View testID="no-limits" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Icon name="check" size={15} tone="green" strokeWidth={2.6} />
      <Text size={14} tone="green" style={{ flex: 1 }}>
        {t("none")}
      </Text>
    </View>
  );
}

/** One restriction, now or before: kind, what it stops, reason, dates, origin, its appeal. */
function SanctionCard({ s, onAppeal }: { s: MySanction; onAppeal: () => void }) {
  const t = useTranslations("settings.restrictions");
  const format = useFormatter();
  const theme = useTheme();
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "long", year: "numeric" });
  const kind = known(SANCTION_KINDS, s.kind) ? t(`kinds.${s.kind}.k`) : s.kind;
  const state = sanctionState(s);
  const appeal = s.appeal_status;
  return (
    <Card
      testID="sanction"
      style={{ gap: 8, borderColor: s.active ? theme.colors.warnText : theme.colors.line }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text weight={700} size={15} style={{ flex: 1 }}>
          {kind}
        </Text>
        <OutlineChip tone={s.active ? "warnText" : "muted"} label={t(`state.${state}`)} />
      </View>
      {known(SANCTION_KINDS, s.kind) ? (
        <Text size={13} tone="muted">
          {t(`kinds.${s.kind}.stops`)}
        </Text>
      ) : null}
      <View style={{ gap: 4 }}>
        <Line k={t("reason")} v={s.reason} />
        <Line k={t("since")} v={day(s.starts_at)} mono />
        <Line
          k={t("until")}
          v={
            s.lifted_at
              ? t("liftedOn", { date: day(s.lifted_at) })
              : s.ends_at
                ? day(s.ends_at)
                : t("untilLifted")
          }
          mono
        />
        <Line k={t("source")} v={t(s.source === "strikes" ? "sources.strikes" : "sources.staff")} />
      </View>
      {appeal || s.appealable ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          {appeal ? (
            <View testID="sanction-appeal">
              <Text
                size={12.5}
                weight={700}
                tone={appeal === "overturned" ? "green" : appeal === "upheld" ? "muted" : "blue"}
              >
                {known(APPEAL_STATES, appeal) ? t(`appealState.${appeal}`) : appeal}
              </Text>
            </View>
          ) : null}
          {s.appealable ? (
            <Button
              size="sm"
              variant="outline"
              icon="scale"
              label={t("appeal")}
              onPress={onAppeal}
              testID="sanction-appeal-open"
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

/** A fact of a restriction: its name, then its value. */
function Line({ k, v, mono = false }: { k: string; v: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Text size={12.5} tone="muted" style={{ width: 84 }}>
        {k}
      </Text>
      <Text size={mono ? 12 : 13} face={mono ? "mono" : "sans"} style={{ flex: 1 }}>
        {v}
      </Text>
    </View>
  );
}

/** One appeal of hers: what was appealed, when, its state, her words and the moderator's answer. */
function AppealCard({ a }: { a: MyAppeal }) {
  const t = useTranslations("settings.restrictions");
  const format = useFormatter();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });
  const href = appealTargetHref(a, { dispute: disputeHref, setup: ROUTES.setup });
  const status = known(APPEAL_STATES, a.status) ? a.status : null;
  const stampTone = status === "overturned" ? "green" : status === "upheld" ? "muted" : "blue";
  return (
    <Card testID="appeal" style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text caps size={10} tone="muted">
            {known(APPEAL_TARGETS, a.target_type) ? t(`targets.${a.target_type}`) : a.target_type}
          </Text>
          <Text size={12} tone="muted">
            {t("sent", { date: day(a.created_at) })}
          </Text>
        </View>
        <View
          style={{
            borderWidth: 2,
            borderColor: theme.colors[stampTone === "muted" ? "lineHi" : stampTone],
            borderRadius: theme.radii.sm,
            paddingHorizontal: 6,
            paddingVertical: 2,
            transform: [{ rotate: "-2deg" }],
            maxWidth: "52%",
          }}
        >
          <Text caps size={10} weight={700} tone={stampTone}>
            {status ? t(`appealState.${status}`) : a.status}
          </Text>
        </View>
      </View>
      <Text size={13.5} lineHeight={19} numberOfLines={3}>
        {a.text}
      </Text>
      {a.decision_reason ? (
        <View
          style={{
            gap: 2,
            paddingStart: 10,
            borderStartWidth: 2,
            borderStartColor: theme.colors.green,
          }}
        >
          <Text caps size={10} tone="muted">
            {t("answer")}
            {a.decided_at ? ` · ${day(a.decided_at)}` : ""}
          </Text>
          <Text size={13.5} lineHeight={19}>
            {a.decision_reason}
          </Text>
        </View>
      ) : status === "open" ? (
        <Text size={12.5} tone="muted">
          {t("waiting")}
        </Text>
      ) : null}
      {href ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(href as Href)}
          hitSlop={8}
          style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 4 }}
        >
          <Text weight={700} size={13.5}>
            {t(a.target_type === "claim_outcome" ? "openDispute" : "openSetup")}
          </Text>
          <Icon name={rtl ? "arrowLeft" : "arrowRight"} size={13} />
        </Pressable>
      ) : null}
    </Card>
  );
}
