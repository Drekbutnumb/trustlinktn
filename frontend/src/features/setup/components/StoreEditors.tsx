"use client";

import { useTranslations } from "next-intl";

import { useStoreSetup } from "../hooks/useStoreSetup";
import { prefillOf } from "../prefill";
import type { SetupCardProps } from "../types";
import { DeliveryStep } from "./steps/DeliveryStep";
import { IdentityStep } from "./steps/IdentityStep";
import { ReturnsStep } from "./steps/ReturnsStep";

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
