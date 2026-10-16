import { View } from "react-native";

import { Button, Card, EmptyState, Kicker, Screen } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { goHome } from "../navigation";

/**
 * The website's unknown page (src/app/[locale]/not-found.tsx): the code, "Page introuvable", why,
 * and "Retour à l'accueil". Expo Router shows it for any path the app does not have (an old link,
 * a mistyped one).
 */
export function NotFoundScreen() {
  const t = useTranslations("errors.notFound");
  const tActions = useTranslations("common.actions");
  return (
    <Screen
      testID="not-found"
      edges={["top", "bottom"]}
      contentStyle={{ flexGrow: 1, justifyContent: "center" }}
    >
      <Card>
        <View style={{ alignItems: "center", paddingTop: 14 }}>
          <Kicker>{t("code")}</Kicker>
        </View>
        <EmptyState
          icon="search"
          title={t("title")}
          text={t("text")}
          action={
            <Button
              testID="not-found-home"
              label={tActions("backHome")}
              variant="outline"
              size="lg"
              block
              style={{ marginTop: 8 }}
              onPress={goHome}
            />
          }
        />
      </Card>
    </Screen>
  );
}
