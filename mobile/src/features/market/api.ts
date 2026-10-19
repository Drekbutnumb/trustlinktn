import { toUploadSource, type PickedAsset } from "@/lib/api";

import { searchByPhoto } from "./web/api";

export * from "./web/api";

export async function searchByPhotoAsset(asset: PickedAsset) {
  const source = await toUploadSource(asset);
  return searchByPhoto(source as unknown as File);
}
