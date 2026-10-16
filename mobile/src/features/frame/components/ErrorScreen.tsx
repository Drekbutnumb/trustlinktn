import { View } from "react-native";
import type { Edge } from "react-native-safe-area-context";

import { Button, Card, EmptyState, Screen, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { goHome } from "../navigation";

export interface ErrorScreenProps {
  /** The caught error; its name and message show in development builds only. */
  error?: Error | null;
  /** "Réessayer": draws the screen again. */
  onRetry: () => void;
  /** "Retour à l'accueil" (default: close the pushed screens and show Accueil). */
  onHome?: () => void;
  /** Safe-area edges (the bottom too when no tab bar is under it). */
  edges?: Edge[];
}

/**
 * The website's error page (src/app/[locale]/error.tsx with `ErrorFallback`): the generic words
 * (`errors.generic`), "Réessayer" and "Retour à l'accueil", in a card with the red line. The
 * error itself is shown in development only, never to the reader of a real build.
 */
export function ErrorScreen({ error, onRetry, onHome = goHome, edges }: ErrorScreenProps) {
  const t = useTranslations("errors.generic");
  const tActions = useTranslations("common.actions");
  const theme = useTheme();
  const details = __DEV__ && error?.message ? `${error.name}: ${error.message}` : null;
  return (
    <Screen
      testID="error-screen"
      edges={edges}
      contentStyle={{ flexGrow: 1, justifyContent: "center" }}
    >
      <Card accessibilityRole="alert" style={{ borderColor: theme.colors.redLine }}>
        <EmptyState
          icon="alert"
          title={t("title")}
          text={t("text")}
          action={
            <View style={{ alignSelf: "stretch", gap: 10, marginTop: 8 }}>
              <Button
                testID="error-retry"
                label={tActions("retry")}
                size="lg"
                block
                onPress={onRetry}
              />
              <Button
                testID="error-home"
                label={tActions("backHome")}
                variant="outline"
                size="lg"
                block
                onPress={onHome}
              />
            </View>
          }
        />
        {details ? (
          <View
            testID="error-details"
            style={{
              borderWidth: 1,
              borderColor: theme.colors.line2,
              backgroundColor: theme.colors.input,
              borderRadius: theme.radii.sm,
              paddingHorizontal: 12,
              paddingVertical: 8,
              marginBottom: 6,
            }}
          >
            <Text face="mono" size={11.5} tone="faint" selectable>
              {details}
            </Text>
          </View>
        ) : null}
      </Card>
    </Screen>
  );
}
