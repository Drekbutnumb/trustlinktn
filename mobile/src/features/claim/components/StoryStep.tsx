import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, DateSheet, Icon, Input, Text } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { dayDate, TEXT_MAX, TITLE_MAX } from "../data";
import type { ClaimForm, ClaimType } from "../hooks/useClaimForm";
import { FieldLabel, Notice } from "./parts";

/** Step 2 · Ce qui s'est passé: the story (and the helper), the title, the date, the amount, the type. */
export function StoryStep({ form }: { form: ClaimForm }) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const format = useFormatter();
  const theme = useTheme();
  const [dateOpen, setDateOpen] = useState(false);

  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 8 }}>
        <FieldLabel label={t("story.label")} hint={t("story.langs")} />
        <Input
          testID="claim-text"
          value={form.text}
          onChangeText={form.setText}
          multiline
          maxLength={TEXT_MAX}
          style={{ minHeight: 150, fontSize: 15, lineHeight: 24 }}
          accessibilityLabel={t("story.label")}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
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
          <View style={{ flex: 1 }} />
          <Text face="mono" size={12} tone="muted">
            {`${form.text.length} / ${TEXT_MAX}`}
          </Text>
        </View>
        <Text size={12.5} tone="muted">
          {t("story.helperNote")}
        </Text>
        {form.numbers.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <Text size={12.5} tone="muted">
              {t("story.willMask")}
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
            <Text size={13} tone="redText">
              {t("story.labels", { words: form.labels.join(", ") })}
            </Text>
          </Notice>
        ) : null}
        {form.missing.length > 0 ? (
          <Text size={12.5} tone="muted">
            {t("story.missing", { n: form.missing.length })}
          </Text>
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
              <TypeChip
                key={ty.code}
                type={ty}
                on={form.type === ty.code}
                onPress={() => form.setType(form.type === ty.code ? null : ty.code)}
              />
            ))}
          </View>
        </View>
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

/** A claim type's name in the reader's locale (the database's words, else the website's). */
function TypeChip({ type, on, onPress }: { type: ClaimType; on: boolean; onPress: () => void }) {
  const theme = useTheme();
  const locale = useLocale() as "fr" | "ar" | "en";
  const tTypes = useTranslations("claimTypes");
  const own = type.name?.[locale]?.trim();
  const label = own || (tTypes.has(type.code) ? tTypes(type.code) : tTypes("other"));
  return (
    <Pressable
      testID={`claim-type-${type.code}`}
      accessibilityRole="button"
      aria-selected={on}
      onPress={onPress}
      style={{
        minHeight: 40,
        justifyContent: "center",
        paddingHorizontal: 14,
        borderRadius: theme.radii.pill * 4,
        borderWidth: 1,
        borderColor: on ? theme.colors.text : theme.colors.line,
        backgroundColor: on ? theme.colors.text : "transparent",
      }}
    >
      <Text size={13} weight={700} tone={on ? "bg" : "text"}>
        {label}
      </Text>
    </Pressable>
  );
}
