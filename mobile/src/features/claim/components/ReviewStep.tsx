import { Pressable, View } from "react-native";

import { Card, Icon, Label, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { CHECK_STEP, isPublicAbout, maskNumbers, type StepId } from "../data";
import type { ClaimForm } from "../hooks/useClaimForm";

/**
 * Step 4 · Avant d'envoyer: the public card as it will look (a store or a delivery company; a
 * number or a buyer stays private: no public version), then the checklist; a check still to do
 * opens the screen that fixes it.
 */
export function ReviewStep({ form, onGo }: { form: ClaimForm; onGo: (step: StepId) => void }) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const theme = useTheme();
  const ok = form.checks.filter((c) => c.state === "ok").length;

  return (
    <View style={{ gap: 14 }}>
      {isPublicAbout(form.about) ? (
        <View
          testID="claim-preview"
          style={{
            gap: 8,
            padding: 16,
            borderRadius: theme.radii.xl,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.lineHi,
            backgroundColor: theme.colors.panel,
          }}
        >
          <Label tone="faint">{t("preview.k")}</Label>
          <Text weight={700} size={15}>
            {form.target?.label ?? t("preview.noTarget")}
          </Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              alignSelf: "flex-start",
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
          <Text size={13} tone="buyer">
            {t("preview.buyer")}
          </Text>
          <Text weight={700} size={16}>
            {form.title || "—"}
          </Text>
          <Text size={13.5} tone="textSoft" numberOfLines={4}>
            {maskNumbers(form.text, form.numbers) || "…"}
          </Text>
          <Text size={12} tone="muted">
            {t("preview.foot")}
          </Text>
        </View>
      ) : (
        <View
          testID="claim-private"
          style={{
            gap: 8,
            padding: 16,
            borderRadius: theme.radii.xl,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.lineHi,
            backgroundColor: theme.colors.panel,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="padlock" size={15} tone="muted" />
            <Label tone="faint">{tApp("privateK")}</Label>
          </View>
          <Text weight={700} size={15}>
            {tApp("privateText")}
          </Text>
          <Text size={13} tone="muted">
            {t(`who.note.${form.about}`)}
          </Text>
        </View>
      )}

      <Card testID="claim-checklist">
        <Label tone="faint">{t("checks.k", { n: ok, of: form.checks.length })}</Label>
        <View style={{ marginTop: 6 }}>
          {form.checks.map((c) => {
            const done = c.state === "ok";
            return (
              <Pressable
                key={c.key}
                testID={`claim-check-${c.key}`}
                accessibilityRole={done ? "text" : "button"}
                disabled={done}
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
                {done ? null : <Icon name="chevronRight" size={15} tone="faint" />}
              </Pressable>
            );
          })}
        </View>
      </Card>
    </View>
  );
}
