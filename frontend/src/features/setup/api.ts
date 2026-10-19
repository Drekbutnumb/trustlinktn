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

export type StorePrefill = Schemas["StorePrefillOut"];

export function getStorePrefill(signal?: AbortSignal): Promise<StorePrefill> {
  return unwrap(api.GET("/api/v1/me/store/prefill", { signal }));
}

export function takePagePicture(): Promise<Schemas["MediaRef"]> {
  return unwrap(api.POST("/api/v1/me/store/prefill/logo"));
}

export async function getMyStoreQr(signal?: AbortSignal): Promise<Blob> {
  const blob = await unwrap(api.GET("/api/v1/me/store/qr.png", { signal, parseAs: "blob" }));
  return blob as unknown as Blob;
}

export function checkOwnership(challengeId: string): Promise<OwnershipChallenge> {
  return unwrap(
    api.POST("/api/v1/stores/ownership/{challenge_id}/check", {
      params: { path: { challenge_id: challengeId } },
    }),
  );
}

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

export function startOwnership(url: string): Promise<OwnershipStart> {
  return unwrap(api.POST("/api/v1/stores/ownership", { body: { url } }));
}

export async function resendEmail(): Promise<void> {
  await unwrap(api.POST("/api/v1/auth/email/resend"));
}

export type StorePicture = Schemas["MediaOut"];

export async function uploadStorePicture(file: File): Promise<StorePicture> {
  const ticket = await unwrap(
    api.POST("/api/v1/media/uploads", {
      body: { mime: file.type || "image/jpeg", size_bytes: file.size },
    }),
  );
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
