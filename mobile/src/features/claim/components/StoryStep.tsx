import { useRef, useState } from "react";
import { Pressable, View, type TextInput } from "react-native";

import { Button, DateSheet, Icon, Input, Pill, SectionLabel, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { useTheme } from "@/theme";

import { ASK_STEP, dayDate, TEXT_MAX, TITLE_MAX, type StepId } from "../data";
import type { ClaimForm } from "../hooks/useClaimForm";
import { ASK_FIELDS, isAskCode, type AskField } from "../web/data";
import { FieldLabel, Notice } from "./parts";
import { Storyline } from "./Storyline";

/**
 * Step 2 · Ce qui s'est passé (the website's part 2): the story with the helper (the person's own
 * words kept: "Voir mon texte d'origine" / "Reprendre mon texte"; what it could not find, each one
 * opening its field), the title, the date, the amount, the type; for a delivery report the facts
 * day by day.
 */
export function StoryStep({ form, onGo }: { form: ClaimForm; onGo: (step: StepId) => void }) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const tTypes = useTranslations("claimTypes");
  const lookups = useLookupWords();
  const format = useFormatter();
  const theme = useTheme();
  const [dateOpen, setDateOpen] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const textRef = useRef<TextInput>(null);
  const amountRef = useRef<TextInput>(null);
  const asks = form.missing.filter((m, i, all) => all.findIndex((x) => x.code === m.code) === i);

  const ask = (field: AskField) => {
    if (field === "date") setDateOpen(true);
    else if (field === "amount") amountRef.current?.focus();
    else if (field === "story") textRef.current?.focus();
    else onGo(ASK_STEP[field]);
  };

  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 8 }}>
        <FieldLabel label={t("story.label")} hint={t("story.langs")} />
        <Input
          ref={textRef}
          testID="claim-text"
          value={form.text}
          onChangeText={form.setText}
          multiline
          maxLength={TEXT_MAX}
          placeholder={t("story.placeholder")}
          style={{ minHeight: 150, fontSize: 15, lineHeight: 24 }}
          accessibilityLabel={t("story.label")}
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <Button
            testID="claim-helper"
            label={t("story.helper")}
            icon="sparkles"
            variant="secondary"
            size="sm"
            loading={form.helperBusy}
            disabled={form.text.trim().length < 10}
            onPress={() => void form.runHelper()}
          />
          {form.original !== null ? (
            <Button
              testID="original-toggle"
              label={showOriginal ? t("story.hideOriginal") : t("story.showOriginal")}
              variant="ghost"
              size="sm"
              haptic={false}
              aria-expanded={showOriginal}
              onPress={() => setShowOriginal((v) => !v)}
            />
          ) : null}
          <View style={{ flex: 1 }} />
          <Text face="mono" size={12} tone="muted">
            {`${form.text.length} / ${TEXT_MAX}`}
          </Text>
        </View>
        <Text size={12.5} tone="muted">
          {form.helperRan ? t("story.helperDone") : t("story.helperNote")}
        </Text>

        {form.original !== null && showOriginal ? (
          <View
            testID="claim-original"
            style={{
              gap: 8,
              padding: 12,
              borderRadius: theme.radii.lg,
              borderWidth: 1,
              borderColor: theme.colors.line2,
              backgroundColor: theme.colors.input,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <SectionLabel tone="faint">{t("story.originalK")}</SectionLabel>
              </View>
              <Button
                testID="original-restore"
                label={t("story.restore")}
                variant="ghost"
                size="sm"
                haptic={false}
                onPress={() => {
                  form.restoreOriginal();
                  setShowOriginal(false);
                }}
              />
            </View>
            <Text size={13.5} tone="textSoft">
              {form.original}
            </Text>
          </View>
        ) : null}

        {asks.length > 0 ? (
          <View
            testID="helper-asks"
            style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}
          >
            <Text size={12.5} tone="muted">
              {t("story.asksK")}
            </Text>
            {asks.map((m) => (
              <Pill
                key={m.code}
                size="sm"
                label={isAskCode(m.code) ? t(`story.ask.${m.code}`) : t("story.ask.other")}
                onPress={() => ask(ASK_FIELDS.get(m.code) ?? "story")}
                testID={`claim-ask-${m.code}`}
              />
            ))}
          </View>
        ) : null}

        {form.numbers.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <Text size={12.5} tone="muted">
              {form.isPrivate ? t("story.staysPrivate") : t("story.willMask")}
            </Text>
            {form.numbers.map((n) => (
              <View
                key={n}
                style={{
                  borderWidth: 1,
                  borderStyle: "dashed",
                  borderColor: theme.colors.warnText,
                  borderRadius: theme.radii.xs,
                  paddingHorizontal: 6,
                }}
              >
                <Text face="mono" size={12.5} tone="warnText">
                  {n}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {form.labels.length > 0 ? (
          <Notice tone="redText" testID="claim-labels">
            <Text size={13} tone="redText" accessibilityRole="alert">
              {t("story.labels", { words: form.labels.join(", ") })}
            </Text>
          </Notice>
        ) : null}
      </View>

      <View style={{ gap: 8 }}>
        <FieldLabel label={t("story.titleLabel")} hint={t("story.titleHint")} />
        <Input
          testID="claim-title"
          value={form.title}
          onChangeText={form.setTitle}
          maxLength={TITLE_MAX}
          placeholder={t("story.titlePh")}
          accessibilityLabel={t("story.titleLabel")}
          returnKeyType="done"
        />
      </View>

      <View style={{ gap: 8 }}>
        <FieldLabel label={t("story.date")} />
        <Pressable
          testID="claim-date"
          accessibilityRole="button"
          accessibilityLabel={t("story.date")}
          onPress={() => setDateOpen(true)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 46,
            paddingHorizontal: 12,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
            backgroundColor: theme.colors.input,
          })}
        >
          <Icon name="calendar" size={17} tone="muted" />
          <Text
            face="mono"
            size={14}
            tone={form.incidentDate ? "text" : "faint"}
            style={{ flex: 1 }}
          >
            {form.incidentDate
              ? format.dateTime(dayDate(form.incidentDate), { dateStyle: "long" })
              : tApp("pickDate")}
          </Text>
          <Icon name="chevronDown" size={15} tone="faint" />
        </Pressable>
      </View>

      <View style={{ gap: 8 }}>
        <FieldLabel label={t("story.amount")} hint={t("story.optional")} />
        <Input
          ref={amountRef}
          testID="claim-amount"
          value={form.amount}
          onChangeText={form.setAmount}
          keyboardType="decimal-pad"
          placeholder="0"
          mono
          accessibilityLabel={t("story.amount")}
        />
      </View>

      {form.claimTypes.length > 0 ? (
        <View style={{ gap: 8 }}>
          <FieldLabel label={t("story.type")} hint={t("story.typeHint")} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {form.claimTypes.map((ty) => (
              <Pill
                key={ty.code}
                testID={`claim-type-${ty.code}`}
                label={lookups.type(ty.code) ?? tTypes("other")}
                on={form.type === ty.code}
                onPress={() => form.setType(form.type === ty.code ? null : ty.code)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {form.storyline ? (
        <Storyline lines={form.timeline} onLines={form.setTimeline} today={form.today} />
      ) : null}

      {dateOpen ? (
        <DateSheet
          open
          onClose={() => setDateOpen(false)}
          value={form.incidentDate}
          today={form.today}
          onPick={form.setIncidentDate}
          title={t("story.date")}
          labels={{
            today: tApp("today"),
            yesterday: tApp("yesterday"),
            prevMonth: tApp("prevMonth"),
            nextMonth: tApp("nextMonth"),
          }}
          testID="claim-date-sheet"
          dayTestIDPrefix="claim-day"
        />
      ) : null}
    </View>
  );
}
