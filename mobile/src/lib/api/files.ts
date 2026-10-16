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

/** A permission of the phone that the reader refused (the camera, for a photo taken now). */
export interface PermissionDenied {
  readonly permission: "camera";
  /** The phone may still ask (Android before "don't ask again"); else only its settings can. */
  readonly canAskAgain: boolean;
}

/** How a pick ended: files, nothing chosen, or the permission it needs refused. */
export type PickResult =
  | { readonly status: "picked"; readonly assets: PickedAsset[] }
  | { readonly status: "cancelled" }
  | ({ readonly status: "denied" } & PermissionDenied);

const deniedListeners = new Set<(denied: PermissionDenied) => void>();

/**
 * Hears every refused permission of `pickFiles()` (the app frame's notice, mounted once in
 * app/_layout.tsx, says it with a way to the phone's settings, so no caller has to). Returns the
 * function that stops listening.
 */
export function onPermissionDenied(listener: (denied: PermissionDenied) => void): () => void {
  deniedListeners.add(listener);
  return () => {
    deniedListeners.delete(listener);
  };
}

/** Pick screenshots / photos (or take one), asking the permission it needs; says how it ended. */
export async function pickFilesResult(options: PickOptions = {}): Promise<PickResult> {
  const mediaTypes: ImagePicker.MediaType[] = options.videos ? ["images", "videos"] : ["images"];
  if (options.camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      return { status: "denied", permission: "camera", canAskAgain: perm.canAskAgain };
    }
    const r = await ImagePicker.launchCameraAsync({ mediaTypes, quality: 0.9, exif: false });
    return picked(r);
  }
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes,
    allowsMultipleSelection: options.multiple ?? false,
    quality: 0.9,
    exif: false,
  });
  return picked(r);
}

function picked(r: ImagePicker.ImagePickerResult): PickResult {
  return r.canceled || !r.assets?.length
    ? { status: "cancelled" }
    : { status: "picked", assets: r.assets };
}

/**
 * Pick screenshots / photos (or take one): asks the permission it needs; `[]` when cancelled or
 * refused. A refusal is never silent: the frame's notice tells it (`onPermissionDenied`).
 */
export async function pickFiles(options: PickOptions = {}): Promise<PickedAsset[]> {
  const result = await pickFilesResult(options);
  if (result.status === "denied") {
    const denied: PermissionDenied = {
      permission: result.permission,
      canAskAgain: result.canAskAgain,
    };
    for (const listener of [...deniedListeners]) listener(denied);
  }
  return result.status === "picked" ? result.assets : [];
}
