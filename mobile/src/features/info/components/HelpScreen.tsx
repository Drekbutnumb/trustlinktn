import { router, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import { View } from "react-native";

import { Button, Text } from "@/components/ui";
import { TicketSheet } from "@/features/settings";
import { useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";

import { InfoPage, InfoSection } from "./parts";

export function HelpScreen({ topics }: { topics: ReactNode }) {
  const t = useTranslations("info.help");
  const { isSignedIn } = useMe();
  const [ticket, setTicket] = useState(false);
  return (
    <InfoPage page="help" title={t("title")} lead={t("lead")}>
      <View accessibilityLabel={t("topicsAria")} testID="help-topics">
        {topics}
      </View>
      <InfoSection id="help-ask" kicker={t("askKicker")} title={t("askK")}>
        <Text size={14} tone="textSoft" lineHeight={21} style={{ marginTop: 6 }}>
          {isSignedIn ? t("ask.signedIn") : t("ask.guest")}
        </Text>
        <View style={{ flexDirection: "row", marginTop: 12 }}>
          {isSignedIn ? (
            <Button
              testID="help-ask-contact"
              variant="secondary"
              icon="moderator"
              label={t("ask.contact")}
              onPress={() => setTicket(true)}
            />
          ) : (
            <Button
              testID="help-ask-sign-in"
              variant="secondary"
              label={t("ask.signIn")}
              onPress={() =>
                router.push(`${ROUTES.signIn}?next=${encodeURIComponent(ROUTES.help)}` as Href)
              }
            />
          )}
        </View>
        <Text size={13} tone="muted" lineHeight={19} style={{ marginTop: 12 }}>
          {t("ask.order")}
        </Text>
      </InfoSection>
      {isSignedIn ? <TicketSheet open={ticket} onClose={() => setTicket(false)} /> : null}
    </InfoPage>
  );
}
