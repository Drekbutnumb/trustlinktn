// SYNCED FROM frontend/src/features/dashboard-b/../setup/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The new-store page's calls (build map section 1, contract docs/contracts/section-1-store-verification.md).
 * Every call goes through the typed client; errors are the shared `ApiError` (field, code).
 *
 * - `getMyStore()`: `GET /me/store`, where the account's store stands (verification, set-up);
 * - `getStoreReference()`: the store lists (types, categories, governorates, return rules...);
 * - details and delivery of my store, read and save;
 * - `skipFirstProduct()`, `openMyStore()`;
 * - "Remplir depuis ma page": `getStorePrefill()`, `takePagePicture()`;
 * - the verification window: `checkOwnership()`, `importOwnershipScreenshot()`,
 *   `startOwnership()` (a new code after "expired" or "refused"), `resendEmail()`.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";
import { putUploadBytes, uploadEvidence, type UploadProgress } from "@/lib/api/uploads";

type Schemas = components["schemas"];

export type StoreSetup = Schemas["StoreSetupOut"];
export type StoreVerification = Schemas["VerificationOut"];
export type SetupStep = Schemas["SetupStepOut"];
export type StoreDetails = Schemas["StoreDetailsOut"];
export type StoreDetailsPatch = Schemas["StoreDetailsIn"];
export type StoreDelivery = Schemas["StoreDeliveryOut"];
export type StoreDeliveryBody = Schemas["StoreDeliveryIn"];
export type StoreReference = Schemas["StoreReferenceOut"];
export type Labels = Schemas["Labels"];
export type OwnershipChallenge = Schemas["ChallengeOut"];

export function getMyStore(signal?: AbortSignal): Promise<StoreSetup> {
  return unwrap(api.GET("/api/v1/me/store", { signal }));
}

export function getStoreReference(signal?: AbortSignal): Promise<StoreReference> {
  return unwrap(api.GET("/api/v1/reference/stores", { signal }));
}

export function getStoreDetails(signal?: AbortSignal): Promise<StoreDetails> {
  return unwrap(api.GET("/api/v1/me/store/details", { signal }));
}

export function saveStoreDetails(patch: StoreDetailsPatch): Promise<StoreDetails> {
  return unwrap(api.PATCH("/api/v1/me/store/details", { body: patch }));
}

export function getStoreDelivery(signal?: AbortSignal): Promise<StoreDelivery> {
  return unwrap(api.GET("/api/v1/me/store/delivery", { signal }));
}

export function saveStoreDelivery(body: StoreDeliveryBody): Promise<StoreDelivery> {
  return unwrap(api.PUT("/api/v1/me/store/delivery", { body }));
}

export function skipFirstProduct(): Promise<StoreSetup> {
  return unwrap(api.POST("/api/v1/me/store/skip-first-product"));
}

export function openMyStore(): Promise<StoreSetup> {
  return unwrap(api.POST("/api/v1/me/store/open"));
}

/* ---- "Remplir depuis ma page" (STO-8) ---- */

export type StorePrefill = Schemas["StorePrefillOut"];

/** What the store's page elsewhere says, as a proposal: nothing is saved by this call. */
export function getStorePrefill(signal?: AbortSignal): Promise<StorePrefill> {
  return unwrap(api.GET("/api/v1/me/store/prefill", { signal }));
}

/** The page's picture as a picture of the store's own (then saved as `logo_media_id`). */
export function takePagePicture(): Promise<Schemas["MediaRef"]> {
  return unwrap(api.POST("/api/v1/me/store/prefill/logo"));
}

/** The QR code of the open store's page (PNG), for "À partager" on the open screen. */
export async function getMyStoreQr(signal?: AbortSignal): Promise<Blob> {
  const blob = await unwrap(api.GET("/api/v1/me/store/qr.png", { signal, parseAs: "blob" }));
  return blob as unknown as Blob;
}

/* ---- the verification window ---- */

/** "Vérifier maintenant": we read the public page for the code. */
export function checkOwnership(challengeId: string): Promise<OwnershipChallenge> {
  return unwrap(
    api.POST("/api/v1/stores/ownership/{challenge_id}/check", {
      params: { path: { challenge_id: challengeId } },
    }),
  );
}

/** "Importez une capture": the real upload, then it goes to a moderator (< 24 h). */
export async function importOwnershipScreenshot(
  challengeId: string,
  file: File,
  onProgress?: (progress: UploadProgress) => void,
): Promise<OwnershipChallenge> {
  const evidence = await uploadEvidence(file, { kind: "profile_screenshot", onProgress });
  return unwrap(
    api.POST("/api/v1/stores/ownership/{challenge_id}/screenshot", {
      params: { path: { challenge_id: challengeId } },
      body: { evidence_id: evidence.id },
    }),
  );
}

export type OwnershipStart = Schemas["StartOut"];

/** A new code for the same page (after "expired", or to try again): the challenge and the store. */
export function startOwnership(url: string): Promise<OwnershipStart> {
  return unwrap(api.POST("/api/v1/stores/ownership", { body: { url } }));
}

/** "Renvoyer le message" (the e-mail of a store born here). */
export async function resendEmail(): Promise<void> {
  await unwrap(api.POST("/api/v1/auth/email/resend"));
}

/* ---- pictures of the store (logo, cover): the community picture upload ---- */

export type StorePicture = Schemas["MediaOut"];

/**
 * "Importer un logo": `POST /media/uploads` (a ticket), the bytes PUT to storage, then
 * `POST /media/{id}/complete`; the media id then goes into the details (`logo_media_id`).
 */
export async function uploadStorePicture(file: File): Promise<StorePicture> {
  const ticket = await unwrap(
    api.POST("/api/v1/media/uploads", {
      body: { mime: file.type || "image/jpeg", size_bytes: file.size },
    }),
  );
  // The shared PUT helper takes an evidence ticket; a media ticket has the same parts (its
  // `media` stands in for `evidence`, which the helper names in its "upload_missing" error).
  await putUploadBytes(
    {
      evidence: ticket.media,
      upload_url: ticket.upload_url,
      method: ticket.method,
      headers: ticket.headers,
      expires_in: ticket.expires_in,
    } as unknown as Parameters<typeof putUploadBytes>[0],
    file,
  );
  return unwrap(
    api.POST("/api/v1/media/{media_id}/complete", {
      params: { path: { media_id: ticket.media.id } },
    }),
  );
}
