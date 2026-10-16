/**
 * One section of "Paramètres" (`/settings/<key>`; website: SettingsScreen's panel): its number,
 * icon and colour, its rows, and the way to the section before and after. A section of the other
 * audience falls back to its neighbour, as on the website. Phone touch: pull to refresh reads
 * every part again; the section's main action (a new ticket, a new address) sits at the bottom.
 */
import { router, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import { View } from "react-native";

import { Button, Screen, Text } from "@/components/ui";
import { GuideSettingsRow, useGuideAnchor } from "@/features/guide";
import { useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { resolveSection, sectionNumber, tokenOfVar } from "../logic";
import { getSettings } from "../web/api";
import { sectionsFor, type SectionKey } from "../web/data";
import { neighbours } from "../web/rules";
import { AccountSection } from "./AccountSection";
import { DeliverySection } from "./DeliverySection";
import { HelpSection } from "./HelpSection";
import { NotificationsSection } from "./NotificationsSection";
import { IconTile, RefreshVersion, SignedOut, TopBar, useLoad } from "./parts";
import { PrivacySection } from "./PrivacySection";
import { RestrictionsSection } from "./RestrictionsSection";
import { SecuritySection } from "./SecuritySection";
import { SellingSection, ShopSection } from "./StoreSections";
import { TicketSheet } from "./TicketSheet";
import { TicketsSection } from "./TicketsSection";
import { UndoProvider, useUndoBar } from "./undo";

export function SettingsSectionScreen({
  section,
  emailToken,
}: {
  section: SectionKey;
  emailToken?: string | null;
}) {
  const { isSignedIn, loading } = useMe();
  const t = useTranslations("settings");
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  if (!isSignedIn) {
    return (
      <Screen>
        <TopBar title={t("title")} />
        <SignedOut loading={loading} />
      </Screen>
    );
  }
  const refresh = () => {
    setRefreshing(true);
    setVersion((n) => n + 1);
    setTimeout(() => setRefreshing(false), 700);
  };
  return (
    <RefreshVersion.Provider value={version}>
      <Section
        asked={section}
        emailToken={emailToken ?? null}
        refreshing={refreshing}
        onRefresh={refresh}
        onChanged={() => setVersion((n) => n + 1)}
      />
    </RefreshVersion.Provider>
  );
}

function Section({
  asked,
  emailToken,
  refreshing,
  onRefresh,
  onChanged,
}: {
  asked: SectionKey;
  emailToken: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations("settings");
  const theme = useTheme();
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  const audience = isStore ? "store" : "buyer";
  const section = resolveSection(asked, audience);
  const meta = sectionsFor(audience).find((s) => s.key === section) ?? sectionsFor(audience)[0];
  const tone = tokenOfVar(meta.color);
  const { prev, next } = neighbours(section, audience);
  const settings = useLoad(getSettings);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const undo = useUndoBar();

  const main =
    section === "tickets" ? (
      <Button
        label={t("tickets.new")}
        icon="plus"
        block
        size="lg"
        onPress={() => setTicketOpen(true)}
        testID="new-ticket"
      />
    ) : section === "delivery" ? (
      <Button
        label={t("delivery.add")}
        icon="plus"
        block
        size="lg"
        onPress={() => setAdding(true)}
        testID="address-add"
      />
    ) : null;
  // "Enregistré · Annuler" rides above the section's main action for five seconds
  const footer =
    undo.bar || main ? (
      <View style={{ gap: 8 }}>
        {undo.bar}
        {main}
      </View>
    ) : undefined;

  return (
    <UndoProvider value={undo.offer}>
      <Screen
        onRefresh={onRefresh}
        refreshing={refreshing}
        footer={footer}
        testID={`settings-${section}`}
      >
        <TopBar title={t("title")} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text
            face="display"
            weight={700}
            size={30}
            tone={tone}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {sectionNumber(section, audience)}
          </Text>
          <IconTile name={meta.icon} tone={tone} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text face="display" weight={700} size={21} accessibilityRole="header">
              {t(`sections.${section}.title`)}
            </Text>
            <Text size={13} tone="muted">
              {t(`sections.${section}.sub`)}
            </Text>
          </View>
        </View>
        <View
          style={{ height: 2, borderRadius: 1, backgroundColor: theme.colors[tone], opacity: 0.7 }}
        />

        {section === "account" ? (
          <AccountSection s={settings} emailToken={emailToken} />
        ) : section === "shop" ? (
          <ShopSection />
        ) : section === "privacy" ? (
          <GuidePart anchor="privacy">
            <PrivacySection isStore={isStore} />
          </GuidePart>
        ) : section === "notifications" ? (
          <NotificationsSection isStore={isStore} />
        ) : section === "delivery" ? (
          <DeliverySection adding={adding} onAdding={setAdding} />
        ) : section === "selling" ? (
          <SellingSection />
        ) : section === "security" ? (
          <SecuritySection s={settings} store={isStore} />
        ) : section === "restrictions" ? (
          <RestrictionsSection />
        ) : section === "tickets" ? (
          <TicketsSection />
        ) : (
          <GuidePart anchor="help">
            <View style={{ gap: 14 }}>
              <GuideSettingsRow />
              <HelpSection onContact={() => setTicketOpen(true)} />
            </View>
          </GuidePart>
        )}

        <View
          style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, marginTop: 4 }}
        >
          {prev ? (
            <Button
              variant="outline"
              size="sm"
              label={`‹ ${t(`sections.${prev}.title`)}`}
              haptic={false}
              onPress={() => router.replace(`/settings/${prev}` as Href)}
            />
          ) : (
            <View />
          )}
          {next ? (
            <Button
              variant="outline"
              size="sm"
              label={`${t(`sections.${next}.title`)} ›`}
              haptic={false}
              onPress={() => router.replace(`/settings/${next}` as Href)}
            />
          ) : null}
        </View>
        <Text size={12.5} tone="faint" align="center">
          {t("autosave")}
        </Text>

        <TicketSheet open={ticketOpen} onClose={() => setTicketOpen(false)} onSent={onChanged} />
      </Screen>
    </UndoProvider>
  );
}

/** A section's part the guide "Premiers pas" lights up (its `anchor`, the website's `data-guide`). */
function GuidePart({ anchor, children }: { anchor: string; children: ReactNode }) {
  return <View {...useGuideAnchor(anchor)}>{children}</View>;
}
