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

export type ShopHours = NonNullable<DetailsDraft["shop_hours"]>;

export type DeliveryZone = DeliveryDraft["zones"][number];

export type GovernorateRef = StoreReference["governorates"][number];
export type StoreTypeRef = StoreReference["store_types"][number];
export type ReturnPolicyRef = StoreReference["return_policies"][number];

export type StepState = "todo" | "done" | "skipped";
