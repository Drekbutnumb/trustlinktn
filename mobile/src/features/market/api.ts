/**
 * The Marché's calls: the website's own (web/api.ts, synced) plus what the phone adds: a picture
 * picked on the phone for "Chercher avec une photo", and the governorate the account keeps (a new
 * phone has none stored yet).
 */
import { api, toUploadSource, unwrap, type PickedAsset } from "@/lib/api";

import { searchByPhoto } from "./web/api";

export * from "./web/api";

/** "Chercher avec une photo" with a photo taken or chosen on the phone. */
export async function searchByPhotoAsset(asset: PickedAsset) {
  const source = await toUploadSource(asset);
  // The shared helper reads `type` and `size` (a Blob has both) and sends the bytes as they are.
  return searchByPhoto(source as unknown as File);
}

/** The governorate this account chose earlier on the Marché (`null` when none). */
export async function getMyGovernorate(signal?: AbortSignal): Promise<string | null> {
  const out = await unwrap(api.GET("/api/v1/me/market/governorate", { signal }));
  return out.code ?? null;
}
