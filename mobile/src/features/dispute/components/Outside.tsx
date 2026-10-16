/**
 * What a reader who is not a party sees under the thread (website `OutsideReader`): no comments —
 * a dispute is told with evidence — so the same problem is a claim of one's own; and the store's
 * other public disputes, its public level (the evidence state of its facts record, never a score),
 * its page here and its report.
 */
import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Button, Card, Icon, Text } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { STATUS_TOKEN } from "../data";
import type { StatusKey } from "../web/types";
import { K } from "./bits";

/** Another public dispute of the same store, already worded by the page. */
export interface OtherDispute {
  href: string;
  title: string;
  status: StatusKey;
  when: string;
}

export function OutsideReader({
  others,
  level,
  reportHref,
  storeHref = null,
  onFile,
}: {
  others: OtherDispute[];
  /** The store's public level words ("Vérifié par un modérateur"), or null when unknown. */
  level: string | null;
  reportHref: string | null;
  /** The store's page here (`/stores/<slug>`), when it has one. */
  storeHref?: string | null;
  onFile: () => void;
}) {
  const t = useTranslations("dispute");
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: 12 }} testID="dispute-outside">
      <Card accent="red">
        <View style={{ gap: 8 }}>
          <K>{t("outside.sameK")}</K>
          <Text size={14} tone="textSoft">
            {t("outside.same")}
          </Text>
          <Button
            testID="dispute-file-own"
            label={t("outside.file")}
            onPress={onFile}
            style={{ marginTop: 4 }}
          />
        </View>
      </Card>
      <Card padded={false}>
        <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 }}>
          <K>{t("outside.othersK")}</K>
        </View>
        {others.length === 0 ? (
          <Text size={13} tone="muted" style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
            {t("outside.none")}
          </Text>
        ) : (
          others.map((o) => (
            <Pressable
              key={o.href}
              accessibilityRole="link"
              onPress={() => router.push(o.href as Href)}
              style={({ pressed }) => ({
                paddingHorizontal: 16,
                paddingVertical: 10,
                gap: 4,
                minHeight: 52,
                backgroundColor: pressed ? c.panel2 : "transparent",
              })}
            >
              <Text size={13.5} weight={700}>
                {o.title}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: c[STATUS_TOKEN[o.status]],
                  }}
                />
                <Text size={12} weight={700}>
                  {t(`band.status.${o.status}`)}
                </Text>
                <Text size={12} tone="muted">
                  · {o.when}
                </Text>
              </View>
            </Pressable>
          ))
        )}
        <View
          style={{
            marginTop: 4,
            paddingHorizontal: 16,
            paddingVertical: 6,
            borderTopWidth: 1,
            borderTopColor: c.line2,
          }}
        >
          {level ? (
            <Text size={12.5} tone="muted" style={{ paddingTop: 6 }} testID="dispute-outside-level">
              {t("outside.level", { level })}
            </Text>
          ) : null}
          {storeHref || reportHref ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16 }}>
              {storeHref ? (
                <CardLink
                  label={t("outside.page")}
                  href={storeHref}
                  testID="dispute-outside-store"
                />
              ) : null}
              {reportHref ? <CardLink label={t("outside.report")} href={reportHref} /> : null}
            </View>
          ) : null}
        </View>
      </Card>
    </View>
  );
}

/** A small link of the card's last line ("Page de la boutique ›", "Rapport de la boutique ›"). */
function CardLink({ label, href, testID }: { label: string; href: string; testID?: string }) {
  const { rtl } = useAppLocale();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(href as Href)}
      testID={testID}
      style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 }}
    >
      <Text size={13} weight={600} tone="muted">
        {label}
      </Text>
      <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
        <Icon name="chevronRight" size={13} tone="muted" strokeWidth={2.6} />
      </View>
    </Pressable>
  );
}
