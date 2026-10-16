import { router, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import { View } from "react-native";

import { Button, Text } from "@/components/ui";
import { TicketSheet } from "@/features/settings";
import { useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";

import { InfoPage, InfoSection } from "./parts";

/**
 * "Aide" for everyone (`/help`, website `info/components/HelpScreen.tsx`): the help topics of
 * Paramètres › Aide (`topics`: the route passes them in; they answer even when the AI is off), then
 * who to ask: a moderator through a ticket (signed in: the ticket window, as everywhere on the
 * phone), a dispute for a problem with an order. Signed in, "Aide" itself opens Paramètres › Aide
 * (`helpHref()`).
 */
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
