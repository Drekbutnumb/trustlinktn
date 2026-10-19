import type {
  SetupStep,
  StoreDelivery,
  StoreDeliveryBody,
  StoreDetails,
  StoreReference,
  StoreSetup,
} from "./api";
import type { PrefillState } from "./prefill";

export type StepKey = SetupStep["key"];

export interface DetailsDraft {
  name: string;
  tagline: string;
  description: string;
  store_type: string | null;
  categories: string[];
  hashtags: string[];
  has_shop: boolean | null;
  shop_address: string;
  shop_governorate: string | null;
  shop_hours: StoreDetails["shop_hours"];
  maps_url: string;
  logo: StoreDetails["logo"];
  tint: string | null;
  return_policy: string | null;
  return_policy_text: string;
}

export type DeliveryDraft = StoreDeliveryBody;

export type FieldErrors = Partial<Record<string, string>>;

export interface VerificationWindowProps {
  store: StoreSetup;
  details: DetailsDraft;
  open: boolean;
  onClose: () => void;
  refresh: () => Promise<StoreSetup>;
  onDone: () => void;
  nativeLimits?: NativeLimits | null;
}

export interface NativeLimits {
  open: number;
  finished: number;
}

export interface SetupCardProps {
  store: StoreSetup;
  reference: StoreReference;
  details: DetailsDraft;
  delivery: DeliveryDraft;
  steps: SetupStep[];
  openStep: StepKey | null;
  onOpenStep: (step: StepKey | null) => void;
  onDetailsChange: (patch: Partial<DetailsDraft>) => void;
  onDeliveryChange: (next: DeliveryDraft) => void;
  onImportLogo: (file: File) => Promise<void>;
  onSkipProduct: () => Promise<void>;
  saving: "idle" | "saving" | "saved" | "error";
  errors: FieldErrors;
  prefill?: PrefillProps;
}

export interface PrefillProps {
  state: PrefillState;
  onFill: () => void;
  onKeep: () => void;
  onUndo: () => void;
}

export type { StoreDelivery, StoreDetails, StoreReference, StoreSetup };
