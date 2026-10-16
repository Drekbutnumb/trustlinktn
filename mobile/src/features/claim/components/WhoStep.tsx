import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Button, Card, Icon, Input, Label, Pill, Text } from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { useTranslations } from "@/lib/i18n";
import { disputeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { aboutIcon } from "../data";
import type { ClaimForm, OpenNotice } from "../hooks/useClaimForm";
import { COMPANY_TARGETS, NUMBER_PROVIDERS, OPEN_STATUSES } from "../web/data";

import { ChoiceRow } from "./parts";

/**
 * Step 1 · Qui (the website's part 1): a store, a number or a wallet (Numéro / D17 / Flouci), a
 * delivery company (or, for a verified store, one of its agents), a buyer (a verified store only).
 * A target taken from an order is never typed or shown in full ("Changer" unlocks it). The choice
 * of who it is about is the guide's "claim-window" part (the claim window's first part).
 */
export function WhoStep({ form }: { form: ClaimForm }) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const theme = useTheme();
  const anchor = useGuideAnchor("claim-window");
  const { about } = form;
  const typed = about !== "company" || form.companyTarget === "agent";
  const placeholder =
    about === "company"
      ? t("who.placeholder.agent")
      : about === "number" && form.provider !== "phone"
        ? t("who.placeholder.wallet")
        : t(`who.placeholder.${about}`);
  const canConfirm =
    about === "company"
      ? !!form.carrier && (form.companyTarget === "company" || !!form.targetInput.trim())
      : !!form.targetInput.trim();

  return (
    <View style={{ gap: 16 }}>
      <View
        {...anchor}
        style={{ gap: 8 }}
        accessibilityRole="radiogroup"
        accessibilityLabel={t("who.aboutAria")}
      >
        <Label>{t("who.aboutAria")}</Label>
        {form.abouts.map((a) => (
          <ChoiceRow
            key={a}
            testID={`claim-about-${a}`}
            icon={aboutIcon(a)}
            label={t(`who.about.${a}`)}
            selected={about === a}
            onPress={() => {
              if (a !== about) form.chooseAbout(a);
            }}
          />
        ))}
      </View>

      {form.target?.fromOrder ? (
        <View
          style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}
          testID="claim-from-order"
        >
          <Text size={13.5} tone="muted" style={{ flexShrink: 1 }}>
            {t("who.fromOrderTarget")}
          </Text>
          <Button
            label={t("who.change")}
            variant="subtle"
            size="sm"
            haptic={false}
            onPress={form.clearTarget}
            testID="claim-target-change"
          />
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {about === "company" && form.store ? (
            <View
              style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
              accessibilityRole="radiogroup"
              accessibilityLabel={t("who.companyTargetAria")}
            >
              {COMPANY_TARGETS.map((c) => (
                <Pill
                  key={c}
                  role="radio"
                  size="sm"
                  label={t(`who.companyTarget.${c}`)}
                  on={form.companyTarget === c}
                  onPress={() => {
                    if (c !== form.companyTarget) form.setCompanyTarget(c);
                  }}
                  testID={`claim-company-target-${c}`}
                />
              ))}
            </View>
          ) : null}

          {about === "number" ? (
            <View
              style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
              accessibilityRole="radiogroup"
              accessibilityLabel={t("who.providerAria")}
            >
              {NUMBER_PROVIDERS.map((v) => (
                <Pill
                  key={v}
                  role="radio"
                  size="sm"
                  label={t(`who.provider.${v}`)}
                  on={form.provider === v}
                  onPress={() => {
                    if (v !== form.provider) form.setProvider(v);
                  }}
                  testID={`provider-${v}`}
                />
              ))}
            </View>
          ) : null}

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
                <ChoiceRow
                  key={c.code}
                  testID={`claim-carrier-${c.code}`}
                  icon="van"
                  label={c.name}
                  selected={form.carrier === c.code}
                  onPress={() => form.pickCarrier(c.code)}
                />
              ))}
            </View>
          ) : null}

          {typed ? (
            <>
              <Input
                testID="claim-target-input"
                label={placeholder}
                accessibilityLabel={placeholder}
                // the label says what to type; the box shows its shape (a link, a +216 number)
                placeholder={about === "store" ? "https://" : "+216 XX XXX XXX"}
                value={form.targetInput}
                onChangeText={form.editTarget}
                mono
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType={about === "store" ? "url" : "phone-pad"}
                returnKeyType="done"
                onSubmitEditing={() => {
                  if (canConfirm) void form.confirmTarget();
                }}
                error={form.targetError}
              />
              <View style={{ flexDirection: "row", gap: 10 }}>
                {about === "store" ? (
                  <Button
                    label={tApp("paste")}
                    variant="outline"
                    icon="clipboard"
                    haptic={false}
                    onPress={async () => {
                      const text = (await Clipboard.getStringAsync().catch(() => "")).trim();
                      if (!text) return;
                      form.editTarget(text);
                      void form.confirmTarget(text);
                    }}
                  />
                ) : null}
                <Button
                  testID="claim-target-confirm"
                  label={t("who.confirm")}
                  variant="secondary"
                  loading={form.resolving}
                  disabled={!canConfirm || form.target !== null}
                  onPress={() => void form.confirmTarget()}
                  style={{ flex: 1 }}
                />
              </View>
            </>
          ) : form.targetError ? (
            <Text size={12.5} tone="redText" accessibilityRole="alert">
              {form.targetError}
            </Text>
          ) : null}
        </View>
      )}

      {form.target ? (
        <Card testID="claim-target-ok">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: theme.radii.md,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: theme.colors.panel2,
              }}
            >
              <Icon name={aboutIcon(about)} size={16} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text weight={700} size={15} numberOfLines={1}>
                {form.targetName}
              </Text>
              <Text size={12.5} tone="muted">
                {t(`who.fact.${form.noteKey}`)}
              </Text>
            </View>
            <Icon name="check" size={18} tone="green" strokeWidth={3} />
          </View>
        </Card>
      ) : null}

      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <Icon name={form.isPrivate ? "lock" : "eye"} size={15} tone="muted" />
        <Text size={13} tone="muted" style={{ flex: 1 }}>
          {t(`who.note.${form.noteKey}`)}
        </Text>
      </View>

      {form.order ? (
        <View
          style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}
          testID="claim-order"
        >
          <Icon name="parcel" size={15} tone="muted" />
          <Text size={13.5} style={{ flex: 1 }}>
            {form.order.reference
              ? t("who.fromOrder", { ref: form.order.reference })
              : t("who.fromOrderNoRef")}
          </Text>
        </View>
      ) : null}
      {form.orderFailed ? (
        <Text size={12.5} tone="warnText" accessibilityRole="alert" testID="claim-order-failed">
          {t("who.orderFailed")}
        </Text>
      ) : null}
      {form.related ? (
        <View
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}
          testID="claim-related"
        >
          <Icon name="chain" size={14} tone="muted" />
          <Text size={13} tone="muted" style={{ flexShrink: 1 }}>
            {t("who.related")}
          </Text>
          <Button
            label={t("who.relatedOpen")}
            variant="ghost"
            size="sm"
            iconEnd="chevronRight"
            haptic={false}
            onPress={() => {
              if (form.related) router.push(disputeHref(form.related) as Href);
            }}
          />
        </View>
      ) : null}

      {form.notice ? <OpenNoticeCard {...form.notice} /> : null}
    </View>
  );
}

/** "Vous avez déjà un litige ouvert avec eux": said, never blocked; a real double said louder. */
function OpenNoticeCard({ dispute, duplicate }: OpenNotice) {
  const t = useTranslations("claim.who");
  const status = (OPEN_STATUSES as readonly string[]).includes(dispute.status)
    ? t(`openStatus.${dispute.status as (typeof OPEN_STATUSES)[number]}`)
    : t("openStatus.other");
  return (
    <Card
      accent={duplicate ? "red" : "warnText"}
      testID="open-notice"
      accessibilityRole={duplicate ? "alert" : undefined}
    >
      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        <Icon
          name={duplicate ? "alert" : "info"}
          size={16}
          tone={duplicate ? "redText" : "warnText"}
        />
        <View style={{ flex: 1, gap: 4 }}>
          <Text size={13.5} weight={700}>
            {duplicate ? t("openDuplicateTitle") : t("openTitle")}
          </Text>
          <Text size={13} tone="muted">
            {`${
              dispute.case_number
                ? t("openLineCase", { title: dispute.title, status, case: dispute.case_number })
                : t("openLine", { title: dispute.title, status })
            } ${duplicate ? t("openDuplicate") : t("openAdvice")}`}
          </Text>
        </View>
      </View>
      <Button
        label={t("openLink")}
        variant="outline"
        size="sm"
        iconEnd="chevronRight"
        haptic={false}
        onPress={() => router.push(disputeHref(dispute.claim_id) as Href)}
        style={{ alignSelf: "flex-start", marginTop: 10 }}
        testID="open-notice-link"
      />
    </Card>
  );
}
