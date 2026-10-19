import { toUploadSource, type PickedAsset } from "@/lib/api";
import { apiOrigin } from "@/lib/config";

import { uploadPhoto } from "./web/api";

export * from "./web/api";

export async function uploadPickedPhoto(asset: PickedAsset) {
  const source = await toUploadSource(asset);
  return uploadPhoto(source as unknown as File);
}

export function absoluteUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^(https?:|data:|blob:|file:)/.test(url)
    ? url
    : `${apiOrigin()}${url.startsWith("/") ? "" : "/"}${url}`;
}
