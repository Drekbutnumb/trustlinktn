/**
 * The Marché's calls: the website's own (web/api.ts, synced) plus what the phone adds: a picture
 * picked on the phone for "Chercher avec une photo".
 */
import { toUploadSource, type PickedAsset } from "@/lib/api";

import { searchByPhoto } from "./web/api";

export * from "./web/api";

/** "Chercher avec une photo" with a photo taken or chosen on the phone. */
export async function searchByPhotoAsset(asset: PickedAsset) {
  const source = await toUploadSource(asset);
  // The shared helper reads `type` and `size` (a Blob has both) and sends the bytes as they are.
  return searchByPhoto(source as unknown as File);
}
