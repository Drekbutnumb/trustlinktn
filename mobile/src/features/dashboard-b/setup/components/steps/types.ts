// SYNCED FROM frontend/src/features/dashboard-b/../setup/components/steps/types.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Shapes the set-up card works with, all derived from the page's contract (`../../types`) and
 * the API shapes (`../../api`): nothing new is declared here.
 */
import type { StoreReference } from "../../api";
import type { DeliveryDraft, DetailsDraft } from "../../types";

export type {
  StepKey,
  SetupCardProps,
  DetailsDraft,
  DeliveryDraft,
  FieldErrors,
  PrefillProps,
} from "../../types";
export type { SetupStep, StoreReference, StoreSetup } from "../../api";

/** Opening hours as saved: per day a list of ["HH:MM", "HH:MM"], or by appointment. */
export type ShopHours = NonNullable<DetailsDraft["shop_hours"]>;

/** One governorate row of a per-governorate delivery. */
export type DeliveryZone = DeliveryDraft["zones"][number];

export type GovernorateRef = StoreReference["governorates"][number];
export type StoreTypeRef = StoreReference["store_types"][number];
export type ReturnPolicyRef = StoreReference["return_policies"][number];

/** What a step header says about the step (drawing chip: "à faire", "fait ✓"; and "passé"). */
export type StepState = "todo" | "done" | "skipped";
