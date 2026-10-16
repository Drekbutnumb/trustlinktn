import { Pressable, View } from "react-native";

import { Card, Icon, Kicker, SectionLabel, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { CHECK_STEP, splitNumbers, type StepId } from "../data";
import type { ClaimForm } from "../hooks/useClaimForm";
import { NEXTS, PRIVATE_LINES, SEES } from "../web/data";

type Lines = (key: string, values?: Record<string, string | number>) => string;

const PREVIEW_CUT = 260;

/**
 * Step 4 · Avant d'envoyer (the website's part 4 and its right column): the dispute card exactly as
 * it will be published (a store, a delivery company), or the private report's card (a number, a
 * buyer, an agent: never public); who will see what, what happens next, "J'ai compris qui verra
 * quoi" (sending waits for it); then the checklist, where a check still to do opens its screen.
 */
export function ReviewStep({ form, onGo }: { form: ClaimForm; onGo: (step: StepId) => void }) {
  const t = useTranslations("claim");
  const theme = useTheme();
  // the lines come from data arrays (web/data.ts): the website's tests check their words
  const tx = t as unknown as Lines;
  const set = form.isPrivate ? "private" : "public";
  const values = { party: t(`party.${form.party}`), who: form.privateSet, days: form.days };

  return (
    <View style={{ gap: 16 }}>
      {form.isPrivate ? (
        // its own kicker says it ("SIGNALEMENT PRIVÉ"); "QUI VERRA QUOI" follows right under it
        <PrivateCard form={form} />
      ) : (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <SectionLabel tone="muted">{t("preview.k")}</SectionLabel>
            </View>
            <Text size={12} tone="faint">
              {t("preview.live")}
            </Text>
          </View>
          <PublicCard form={form} />
        </>
      )}

      <View style={{ gap: 10 }} testID="claim-before">
        <SectionLabel tone="faint">{t("before.seesK")}</SectionLabel>
        <Card padded={false}>
          {SEES[set].map((row, i) => (
            <View
              key={row.key}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderTopWidth: i > 0 ? 1 : 0,
                borderTopColor: theme.colors.line2,
              }}
            >
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                }}
              >
                <Icon name={row.icon} size={15} tone="muted" />
              </View>
              <Text size={13.5} style={{ flex: 1 }}>
                <Text size={13.5} weight={700}>
                  {tx(`sees.${set}.${row.key}.k`, values)}
                </Text>
                <Text size={13.5} tone="muted">
                  {` ${tx(`sees.${set}.${row.key}.v`, values)}`}
                </Text>
              </Text>
            </View>
          ))}
        </Card>

        <SectionLabel tone="faint">{t("before.nextK")}</SectionLabel>
        <Card padded={false}>
          {NEXTS[set].map((key, i) => (
            <View
              key={key}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderTopWidth: i > 0 ? 1 : 0,
                borderTopColor: theme.colors.line2,
              }}
            >
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor: theme.colors.lineHi,
                }}
              >
                <Text face="mono" size={11} weight={600} tone="muted">
                  {String(i + 1)}
                </Text>
              </View>
              <Text size={13.5} style={{ flex: 1 }}>
                <Text size={13.5} weight={700}>
                  {tx(`nexts.${set}.${key}.k`, values)}
                </Text>
                <Text size={13.5} tone="muted">
                  {` ${tx(`nexts.${set}.${key}.v`, values)}`}
                </Text>
              </Text>
            </View>
          ))}
        </Card>

        <Pressable
          testID="claim-consent"
          accessibilityRole="checkbox"
          aria-checked={form.consent}
          onPress={() => form.setConsent(!form.consent)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            minHeight: 50,
            paddingHorizontal: 12,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: form.consent ? theme.colors.green : theme.colors.lineHi,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: theme.radii.xs,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: form.consent ? 0 : 1.5,
              borderColor: theme.colors.lineHi,
              backgroundColor: form.consent ? theme.colors.green : "transparent",
            }}
          >
            {form.consent ? <Icon name="check" size={14} strokeWidth={3.4} tone="bg" /> : null}
          </View>
          <Text size={14} weight={700} style={{ flex: 1 }}>
            {t("before.consent")}
          </Text>
        </Pressable>
      </View>

      <Card testID="claim-checklist">
        <Kicker>{t("checks.k", { n: form.okChecks, of: form.checks.length })}</Kicker>
        <View style={{ marginTop: 6 }}>
          {form.checks.map((c) => {
            const done = c.state === "ok";
            // the consent is given just above, on this screen: its line only says it
            const opens = !done && CHECK_STEP[c.key] !== "review";
            return (
              <Pressable
                key={c.key}
                testID={`claim-check-${c.key}`}
                accessibilityRole={opens ? "button" : "text"}
                disabled={!opens}
                onPress={() => onGo(CHECK_STEP[c.key])}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  minHeight: 44,
                  borderRadius: theme.radii.sm,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Text
                  weight={700}
                  size={15}
                  tone={done ? "green" : c.state === "warn" ? "warnText" : "faint"}
                  style={{ width: 16 }}
                  align="center"
                >
                  {done ? "✓" : c.state === "warn" ? "!" : "·"}
                </Text>
                <Text size={14} weight={done ? 400 : 700} style={{ flex: 1 }}>
                  {t(`checks.${c.key}`, { n: c.n ?? 0 })}
                </Text>
                {opens ? <Icon name="chevronRight" size={15} tone="faint" /> : null}
              </Pressable>
            );
          })}
        </View>
      </Card>
    </View>
  );
}

/** The dispute card as the public will read it: the numbers of the story masked, the facts. */
function PublicCard({ form }: { form: ClaimForm }) {
  const t = useTranslations("claim");
  const theme = useTheme();
  const cut = form.text.length > PREVIEW_CUT ? `${form.text.slice(0, PREVIEW_CUT)}…` : form.text;
  const parts = splitNumbers(cut, form.numbers);
  return (
    <View
      testID="claim-preview"
      style={{
        gap: 8,
        padding: 16,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
        borderStartWidth: 3,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.line2,
        }}
      >
        <Text weight={700} size={15} numberOfLines={1} style={{ flex: 1 }}>
          {form.targetName ?? t("preview.noTarget")}
        </Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 28,
            paddingHorizontal: 8,
            borderRadius: theme.radii.sm,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.lineHi,
          }}
        >
          <Icon name="clock" size={12} tone="muted" strokeWidth={2.4} />
          <Text size={12} weight={700} tone="muted">
            {t("preview.state")}
          </Text>
        </View>
      </View>
      <Text size={13} weight={700} tone="buyer">
        {t("preview.buyer")}
      </Text>
      <Text face="display" weight={700} size={17}>
        {form.title || "—"}
      </Text>
      {form.facts.length > 0 ? (
        <View
          style={{
            flexDirection: "row",
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.line2,
          }}
        >
          {form.facts.map((f, i) => (
            <View
              key={f.k}
              style={{
                flex: 1,
                minWidth: 0,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderStartWidth: i > 0 ? 1 : 0,
                borderStartColor: theme.colors.line2,
              }}
            >
              <Kicker>{f.k}</Kicker>
              <Text face="mono" size={12} weight={600} numberOfLines={1}>
                {f.v}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <Text size={13.5} tone="textSoft" numberOfLines={5}>
        {parts.length === 0
          ? "…"
          : parts.map((part, i) =>
              part.masked ? (
                <Text
                  key={i}
                  size={13.5}
                  accessibilityLabel={t("preview.maskedNumber")}
                  style={{ backgroundColor: theme.colors.mask, color: theme.colors.mask }}
                >
                  {" ".repeat(12)}
                </Text>
              ) : (
                <Text key={i} size={13.5} tone="textSoft">
                  {part.text}
                </Text>
              ),
            )}
      </Text>
      {form.proofs.length > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="eyeOff" size={12} tone="muted" strokeWidth={2.4} />
          <Text size={12} tone="muted" style={{ flex: 1 }}>
            {t("preview.proofs", { n: form.proofs.filter((p) => p.status === "ready").length })}
          </Text>
        </View>
      ) : null}
      <View style={{ paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.colors.line2 }}>
        <Text size={12} tone="muted">
          {t("preview.foot")}
        </Text>
      </View>
    </View>
  );
}

/** "SIGNALEMENT PRIVÉ · Pas de version publique", with who sees what (a number, a buyer, an agent). */
function PrivateCard({ form }: { form: ClaimForm }) {
  const t = useTranslations("claim");
  const theme = useTheme();
  const tx = t as unknown as Lines;
  return (
    <View
      testID="claim-private"
      style={{
        padding: 16,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1.5,
            borderColor: theme.colors.lineHi,
          }}
        >
          <Icon name="lock" size={18} tone="muted" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Kicker>{t("private.k")}</Kicker>
          <Text face="display" weight={700} size={18}>
            {t("private.title")}
          </Text>
        </View>
      </View>
      <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: theme.colors.line2 }}>
        {PRIVATE_LINES[form.privateSet].map((key) => (
          <View
            key={key}
            style={{
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line2,
            }}
          >
            <Text size={13}>
              <Text size={13} weight={700}>
                {tx(`private.${form.privateSet}.${key}.k`)}
              </Text>
              <Text size={13} tone="muted">
                {` ${tx(`private.${form.privateSet}.${key}.v`)}`}
              </Text>
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
