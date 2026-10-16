// SYNCED FROM frontend/src/features/dashboard-b/../setup/types.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The contracts between the parts of the new-store page (`/setup`, drawing start-desktop):
 * - the page (`components/SetupPage.tsx`, lead): data, stages, the stations line, the locked hero,
 *   the shop front, the live preview of the store page, the open screen;
 * - the verification window (`components/window/`, its own builder): `VerificationWindowProps`;
 * - the set-up card "Mise en route" (`components/steps/`, its own builder): `SetupCardProps`.
 * The page owns the data and saves it; the parts are controlled and call back.
 */
import type {
  SetupStep,
  StoreDelivery,
  StoreDeliveryBody,
  StoreDetails,
  StoreReference,
  StoreSetup,
} from "./api";
import type { PrefillState } from "./prefill";

/** Which of the four steps (drawing: L'enseigne, La livraison, Les retours, Un premier produit). */
export type StepKey = SetupStep["key"];

/**
 * The details as the form edits them (what `PATCH /me/store/details` takes, filled): the page
 * keeps it, the steps change it, the live preview draws it, the page saves it (debounced).
 */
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
  /** The drawing offers ready choices; saved as `ShopHours` (see `hoursPresets` in data.ts). */
  shop_hours: StoreDetails["shop_hours"];
  maps_url: string;
  logo: StoreDetails["logo"];
  tint: string | null;
  return_policy: string | null;
  return_policy_text: string;
}

/** The delivery as the form edits it (what `PUT /me/store/delivery` takes). */
export type DeliveryDraft = StoreDeliveryBody;

/** A field the server refused on the last save: the error code per field (`ApiError.field`). */
export type FieldErrors = Partial<Record<string, string>>;

export interface VerificationWindowProps {
  /** Where the store stands (`GET /me/store`): kind, profile, verification, steps. */
  store: StoreSetup;
  /** For the small copy of the store's page on the right of the window (name, line, logo, tint). */
  details: DetailsDraft;
  /** The account's e-mail, masked, for a store born here (also in `store.verification.email_hint`). */
  open: boolean;
  /** "Plus tard", the X, Escape: the window closes, the lock stays. */
  onClose: () => void;
  /**
   * After any action of the window (a check, an imported screenshot, a confirmed code, a new code),
   * the page fetches `GET /me/store` again and hands the new `store` back through the props.
   * The window shows the verified seal and the unlocked actions, then "Continuer" calls `onDone`.
   */
  refresh: () => Promise<StoreSetup>;
  /** "Continuer" after the seal: the page shows the set-up. */
  onDone: () => void;
  /**
   * A store born here starts with an order cap (settings `native_store_*`, from
   * `GET /reference/stores` limits); the seal's note says it. `null`: the note is left out.
   */
  nativeLimits?: NativeLimits | null;
}

/** The order cap of a new store born here: open orders at most, until this many are finished. */
export interface NativeLimits {
  open: number;
  finished: number;
}

export interface SetupCardProps {
  store: StoreSetup;
  reference: StoreReference;
  details: DetailsDraft;
  delivery: DeliveryDraft;
  /** The server's view of the four steps (done / skipped), from `store.steps`. */
  steps: SetupStep[];
  /** The step that is open (one at a time, drawing `ob-sh`); the live preview lights its part. */
  openStep: StepKey | null;
  onOpenStep: (step: StepKey | null) => void;
  onDetailsChange: (patch: Partial<DetailsDraft>) => void;
  onDeliveryChange: (next: DeliveryDraft) => void;
  /** "Importer un logo": uploads the file for real and sets the logo; rejects with an ApiError. */
  onImportLogo: (file: File) => Promise<void>;
  /** "Passer pour l'instant" on the first-product step. */
  onSkipProduct: () => Promise<void>;
  /** Saving state of the last change (for a quiet "Enregistré" / "Enregistrement…"). */
  saving: "idle" | "saving" | "saved" | "error";
  errors: FieldErrors;
  /**
   * "Remplir depuis ma page" (STO-8) on the first step: given for a verified store with a page
   * elsewhere (the button is never shown to a store born here). Left out: no button.
   */
  prefill?: PrefillProps;
}

/** The button "Remplir depuis ma page" and its state (the page's hook keeps it). */
export interface PrefillProps {
  state: PrefillState;
  /** Reads the page's proposal and fills the fields (nothing is saved). */
  onFill: () => void;
  /** "Enregistrer": the filled values are saved. */
  onKeep: () => void;
  /** "Annuler": the filled values go. */
  onUndo: () => void;
}

export type { StoreDelivery, StoreDetails, StoreReference, StoreSetup };
