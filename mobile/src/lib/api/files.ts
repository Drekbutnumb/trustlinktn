/**
 * From a photo, screenshot or video picked on the phone (expo-image-picker) to what the shared
 * upload helpers take (`UploadSource`: a Blob with a name and a type, frontend/src/lib/api/uploads.ts).
 */
import * as ImagePicker from "expo-image-picker";

import type { UploadSource } from "./uploads";

export type PickedAsset = ImagePicker.ImagePickerAsset;

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  gif: "image/gif",
  mp4: "video/mp4",
  mov: "video/quicktime",
  pdf: "application/pdf",
};

/** The picked file as a Blob with its name and type (read from the phone's own storage). */
export async function toUploadSource(asset: PickedAsset): Promise<UploadSource> {
  const name = asset.fileName ?? asset.uri.split("/").pop() ?? "file";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const type = asset.mimeType ?? EXT_MIME[ext] ?? "application/octet-stream";
  const raw = await (await fetch(asset.uri)).blob();
  const blob = raw.type === type ? raw : new Blob([raw], { type });
  return Object.assign(blob, { name }) as UploadSource;
}

export interface PickOptions {
  /** Several files at once (proofs of a claim). */
  multiple?: boolean;
  /** Photos only, or photos and videos (a video is a proof too, never alone). */
  videos?: boolean;
  /** Take a photo with the camera instead of choosing one. */
  camera?: boolean;
}

/** Pick screenshots / photos (or take one): asks the permission it needs; `[]` when cancelled. */
export async function pickFiles(options: PickOptions = {}): Promise<PickedAsset[]> {
  const mediaTypes: ImagePicker.MediaType[] = options.videos ? ["images", "videos"] : ["images"];
  if (options.camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return [];
    const r = await ImagePicker.launchCameraAsync({ mediaTypes, quality: 0.9, exif: false });
    return r.canceled ? [] : r.assets;
  }
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes,
    allowsMultipleSelection: options.multiple ?? false,
    quality: 0.9,
    exif: false,
  });
  return r.canceled ? [] : r.assets;
}
