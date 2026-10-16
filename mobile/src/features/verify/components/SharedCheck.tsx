import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { Button, EmptyState, Screen, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { sharedReport } from "../api";

/**
 * A shared report's link (`/check/s/<code>`, the address `POST /lookup/store/share` gives): the code
 * leads to its store (`GET /public/checks/{code}`, never evidence, never a person), whose full
 * public report opens in "Vérifier".
 */
export function SharedCheck({ code }: { code: string }) {
  const tApp = useTranslations("app.verify.shared");
  const t = useTranslations("verify");
  const theme = useTheme();
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const c = new AbortController();
    sharedReport(code, c.signal).then(
      (shared) =>
        router.replace({ pathname: ROUTES.check, params: { q: shared.store.url } } as Href),
      () => {
        if (!c.signal.aborted) setGone(true);
      },
    );
    return () => c.abort();
  }, [code]);

  return (
    <Screen title={t("title")} testID="shared-check">
      {gone ? (
        <EmptyState
          icon="link"
          title={tApp("gone")}
          action={
            <Button
              label={t("search.check")}
              onPress={() => router.replace(ROUTES.check as Href)}
            />
          }
        />
      ) : (
        <View style={{ alignItems: "center", gap: 12, paddingVertical: 40 }}>
          <ActivityIndicator color={theme.colors.red} />
          <Text tone="muted">{tApp("opening")}</Text>
        </View>
      )}
    </Screen>
  );
}
