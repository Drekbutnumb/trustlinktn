/**
 * Messages' calls. The conversation calls are the website's (`./web/api`, synced); here only what the
 * phone adds: a photo picked on the phone sent as a message photo. A reported message opens the
 * shared ticket window (`TicketSheet` of the settings feature, the website's `openTicket`).
 */
import { toUploadSource, type PickedAsset } from "@/lib/api";
import { apiOrigin } from "@/lib/config";

import { uploadPhoto } from "./web/api";

export * from "./web/api";

/** A photo picked on the phone, uploaded as a message photo (`POST /media/uploads`). */
export async function uploadPickedPhoto(asset: PickedAsset) {
  const source = await toUploadSource(asset);
  // the website's helper takes a File; the phone's Blob with a name and a type is the same thing
  return uploadPhoto(source as unknown as File);
}

/** A storage URL as the phone can load it (relative ones go to the API's origin). */
export function absoluteUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^(https?:|data:|blob:|file:)/.test(url)
    ? url
    : `${apiOrigin()}${url.startsWith("/") ? "" : "/"}${url}`;
}
