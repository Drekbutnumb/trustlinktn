"use client";

import { useTranslations } from "next-intl";

import { useStoreSetup } from "../hooks/useStoreSetup";
import { prefillOf } from "../prefill";
import type { SetupCardProps } from "../types";
import { DeliveryStep } from "./steps/DeliveryStep";
import { IdentityStep } from "./steps/IdentityStep";
import { ReturnsStep } from "./steps/ReturnsStep";

/**
 * The set-up's editors once the store is open (open questions 55 and 65): "L'enseigne et le
 * magasin" (type, categories, hashtags, the shop, its hours and Maps link) for Paramètres ›
 * Boutique, the delivery (zones, fees, delays) for Ma boutique › Livraison, and the returns (a
 * ready rule or the store's own words, never both) for Ma boutique › Réglages › La boutique. The
 * same fields as in /setup, saved the same way (a quiet save after each change).
 */
export function StoreIdentityEditor() {
  const props = useEditorProps();
  return props ? (
    <div data-testid="identity-editor">
      <IdentityStep {...props} />
      <SaveState saving={props.saving} />
    </div>
  ) : null;
}

export function StoreDeliveryEditor() {
  const props = useEditorProps();
  return props ? (
    <div data-testid="delivery-editor">
      <DeliveryStep {...props} />
      <SaveState saving={props.saving} />
    </div>
  ) : null;
}

export function StoreReturnsEditor() {
  const props = useEditorProps();
  return props ? (
    <div data-testid="returns-editor">
      <ReturnsStep {...props} />
      <SaveState saving={props.saving} />
    </div>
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
  const t = useTranslations("setup.editors");
  if (saving === "idle") return null;
  return (
    <p
      role="status"
      className={
        saving === "error"
          ? "m-0 mt-2 text-[12.5px] text-red-text"
          : "m-0 mt-2 text-[12.5px] text-muted"
      }
    >
      {t(saving)}
    </p>
  );
}
