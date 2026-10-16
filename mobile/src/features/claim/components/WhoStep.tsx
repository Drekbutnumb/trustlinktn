import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Button, Card, Icon, Input, Label, OptionRow, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { disputeHref } from "@/lib/routes";

import { ABOUT_ICON, isPublicAbout } from "../data";
import type { ClaimForm } from "../hooks/useClaimForm";
import { Notice } from "./parts";

/** Step 1 · Qui: what it is about, then the store link, the number or the delivery company. */
export function WhoStep({ form }: { form: ClaimForm }) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const { about } = form;

  return (
    <View style={{ gap: 16 }}>
      <View
        style={{ gap: 8 }}
        accessibilityRole="radiogroup"
        accessibilityLabel={t("who.aboutAria")}
      >
        <Label>{t("who.aboutAria")}</Label>
        {form.abouts.map((a) => (
          <OptionRow
            key={a}
            testID={`claim-about-${a}`}
            icon={ABOUT_ICON[a]}
            label={t(`who.about.${a}`)}
            selected={about === a}
            onPress={() => form.chooseAbout(a)}
          />
        ))}
      </View>

      {about === "company" ? (
        <View
          style={{ gap: 8 }}
          accessibilityRole="radiogroup"
          accessibilityLabel={t("who.company")}
        >
          <Label>{t("who.company")}</Label>
          {form.carriers.length === 0 ? (
            <Text tone="muted" size={13.5}>
              {t("who.pickCompany")}
            </Text>
          ) : null}
          {form.carriers.map((c) => (
            <OptionRow
              key={c.code}
              testID={`claim-carrier-${c.code}`}
              icon="truck"
              label={c.name}
              selected={form.targetInput === c.code}
              onPress={() => {
                form.editTarget(c.code);
                void form.resolveTarget(c.code);
              }}
            />
          ))}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <Input
            testID="claim-target-input"
            label={t(`who.placeholder.${about}`)}
            accessibilityLabel={t(`who.placeholder.${about}`)}
            // The label says what to type; the box shows its shape (a link, a +216 number).
            placeholder={about === "store" ? "https://" : "+216 XX XXX XXX"}
            value={form.targetInput}
            onChangeText={form.editTarget}
            mono
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType={about === "store" ? "url" : "phone-pad"}
            returnKeyType="done"
            onSubmitEditing={() => {
              if (form.targetInput.trim()) void form.resolveTarget();
            }}
            error={form.targetError}
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            {about === "store" ? (
              <Button
                label={tApp("paste")}
                variant="outline"
                icon="clipboard"
                onPress={async () => {
                  const text = (await Clipboard.getStringAsync().catch(() => "")).trim();
                  if (!text) return;
                  form.editTarget(text);
                  void form.resolveTarget(text);
                }}
              />
            ) : null}
            <Button
              testID="claim-target-confirm"
              label={t("who.confirm")}
              variant="secondary"
              loading={form.resolving}
              disabled={!form.targetInput.trim() || form.target !== null}
              onPress={() => void form.resolveTarget()}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      )}

      {form.target ? (
        <Card accent="green" testID="claim-target-ok">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Icon name="check" size={18} tone="green" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                weight={700}
                size={15.5}
                face={about === "store" || about === "company" ? "sans" : "mono"}
              >
                {form.target.label}
              </Text>
              <Text size={12.5} tone="muted">
                {t("checks.target")}
              </Text>
            </View>
          </View>
        </Card>
      ) : null}

      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <Icon name={isPublicAbout(about) ? "eye" : "padlock"} size={15} tone="muted" />
        <Text size={13} tone="muted" style={{ flex: 1 }}>
          {t(`who.note.${about}`)}
        </Text>
      </View>

      {form.openNotice ? (
        <Notice testID="open-notice">
          <Text size={13.5} tone="warnText">
            {form.openNotice.caseNumber
              ? t("who.openWithCase", { case: form.openNotice.caseNumber })
              : t("who.open")}
          </Text>
          <Button
            label={tApp("openDispute")}
            variant="outline"
            size="sm"
            iconEnd="chevronRight"
            haptic={false}
            onPress={() => {
              if (form.openNotice) router.push(disputeHref(form.openNotice.claimId) as Href);
            }}
          />
        </Notice>
      ) : null}
    </View>
  );
}
