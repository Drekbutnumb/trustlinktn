/**
 * Step 4, "Un premier produit" (website steps/ProductStep.tsx, drawing `sp.is4`): "Créer mon
 * premier produit" opens the product window of "Ma boutique", or "Passer pour l'instant": the store
 * may open after the first three steps. Done once a product is published (or waits for a
 * moderator); once skipped it says "passé" and the skip button goes.
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { Button, Text } from "@/components/ui";
import { isApiError } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { dashboardHref } from "@/lib/routes";

import { stepStateOf } from "../../web/components/steps/rules";
import type { SetupCardProps } from "../../web/components/steps/types";
import { FieldError } from "../parts";

export function ProductStep({ steps, onSkipProduct }: SetupCardProps) {
  const tr = useTranslations("setup.steps.product");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = stepStateOf(steps, "first_product");

  async function skip() {
    setBusy(true);
    setError(null);
    try {
      await onSkipProduct();
    } catch (failure) {
      setError(isApiError(failure) ? failure.code : "network");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 10 }} testID="product-step">
      <Text size={13.5} tone="muted" lineHeight={20}>
        {tr("text")}
      </Text>
      {state !== "done" ? (
        <Button
          testID="create-product"
          size="lg"
          block
          icon="plus"
          label={tr("create")}
          onPress={() => router.push(`${dashboardHref("products")}?product=new` as Href)}
        />
      ) : null}
      {state === "todo" ? (
        <Button
          testID="skip-product"
          size="lg"
          block
          variant="outline"
          label={tr("skip")}
          loading={busy}
          onPress={() => void skip()}
        />
      ) : null}
      <FieldError code={error} />
    </View>
  );
}
