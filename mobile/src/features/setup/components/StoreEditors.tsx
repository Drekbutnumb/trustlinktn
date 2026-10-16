/**
 * The set-up's editors once the store is open (website components/StoreEditors.tsx): "L'enseigne
 * et le magasin" for Paramètres › Boutique, the delivery for Ma boutique › Livraison and the returns
 * (a ready rule or the store's own words, as the store page shows them) for Ma boutique › Réglages.
 * The same
 * fields as in `/setup`, saved the same way (a quiet save after each change). Exported from the
 * feature's index for the phone's settings and dashboard screens.
 */
import { View } from "react-native";

import { Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { useStoreSetup } from "../web/hooks/useStoreSetup";
import { prefillOf } from "../web/prefill";
import type { SetupCardProps } from "../web/types";
import { TintProvider } from "./parts";
import { DeliveryStep } from "./steps/DeliveryStep";
import { IdentityStep } from "./steps/IdentityStep";
import { ReturnsStep } from "./steps/ReturnsStep";

export function StoreIdentityEditor() {
  const props = useEditorProps();
  return props ? (
    <TintProvider tint={props.details.tint}>
      <View testID="identity-editor" style={{ gap: 10 }}>
        <IdentityStep {...props} />
        <SaveState saving={props.saving} />
      </View>
    </TintProvider>
  ) : null;
}

export function StoreDeliveryEditor() {
  const props = useEditorProps();
  return props ? (
    <TintProvider tint={props.details.tint}>
      <View testID="delivery-editor" style={{ gap: 10 }}>
        <DeliveryStep {...props} />
        <SaveState saving={props.saving} />
      </View>
    </TintProvider>
  ) : null;
}

/** "Retours et échanges": the rule or the words the store page shows (one or the other, never both). */
export function StoreReturnsEditor() {
  const props = useEditorProps();
  return props ? (
    <TintProvider tint={props.details.tint}>
      <View testID="returns-editor" style={{ gap: 10 }}>
        <ReturnsStep {...props} />
        <SaveState saving={props.saving} />
      </View>
    </TintProvider>
  ) : null;
}

function useEditorProps(): SetupCardProps | null {
  const setup = useStoreSetup();
  if (setup.load.status !== "ready") return null;
  const page =
    setup.load.store.kind === "page" && setup.load.store.verification.state === "verified";
  return {
    // "Remplir depuis ma page" (STO-8): a verified store with a page elsewhere
    prefill: page ? prefillOf(setup) : undefined,
    store: setup.load.store,
    reference: setup.load.reference,
    details: setup.details,
    delivery: setup.delivery,
    steps: setup.load.store.steps,
    openStep: null,
    onOpenStep: () => undefined,
    onDetailsChange: setup.changeDetails,
    onDeliveryChange: setup.changeDelivery,
    onImportLogo: setup.importLogo,
    onSkipProduct: setup.skipProduct,
    saving: setup.saving,
    errors: setup.errors,
  };
}

function SaveState({ saving }: { saving: SetupCardProps["saving"] }) {
  const tr = useTranslations("setup.editors");
  if (saving === "idle") return null;
  return (
    <Text
      size={12.5}
      tone={saving === "error" ? "redText" : "muted"}
      accessibilityLiveRegion="polite"
    >
      {tr(saving)}
    </Text>
  );
}
