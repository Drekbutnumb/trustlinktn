/**
 * From a photo, screenshot or video picked on the phone (expo-image-picker), or a file chosen in the
 * phone's files ("Choisir un fichier", expo-document-picker: a PDF, a receipt from the downloads), to
 * what the shared upload helpers take (`UploadSource`: a Blob with a name and a type,
 * frontend/src/lib/api/uploads.ts). Both come out as a `PickedAsset`, so every caller sends them the
 * same way (`toUploadSource`, then `uploadEvidence` / `uploadMedia`).
 */
import * as DocumentPicker from "expo-document-picker";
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

/* ------------------------------------------------------------------ "Choisir un fichier" */

/**
 * The mime types of a place's `accept` list, for the phone's file picker: the website's own list
 * for that place (`EVIDENCE_ACCEPT`, `RECEIPT_ACCEPT`, the reply's `file_mimes`...). Extensions
 * (".heic") are left out (the phone filters by type), duplicates and blanks too.
 *
 * `"image/jpeg,.heic,application/pdf"` -> `["image/jpeg", "application/pdf"]`
 */
export function documentTypes(accept: string | readonly string[]): string[] {
  const list = typeof accept === "string" ? accept.split(",") : accept;
  const out: string[] = [];
  for (const raw of list) {
    const type = raw.trim().toLowerCase();
    if (!type || type.startsWith(".") || !type.includes("/")) continue;
    if (!out.includes(type)) out.push(type);
  }
  return out;
}

/** Whether `mime` is one of `types` (`image/*` takes any image). An empty mime never is. */
export function acceptsMime(types: readonly string[], mime: string | null | undefined): boolean {
  const m = (mime ?? "").toLowerCase().trim();
  if (!m) return false;
  return types.some((raw) => {
    const type = raw.toLowerCase().trim();
    if (type === "*/*") return true;
    if (type.endsWith("/*")) return m.startsWith(type.slice(0, -1));
    return type === m;
  });
}

/** A file's type: the one the phone gave, else a guess from its name's extension. */
function mimeOfFile(name: string, given: string | null | undefined): string {
  const own = (given ?? "").toLowerCase().trim();
  if (own && own !== "application/octet-stream") return own;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return EXT_MIME[ext] ?? own;
}

/** What the file picker gives for one file (`DocumentPickerAsset`; a test builds its own). */
export type ChosenDocument = Pick<
  DocumentPicker.DocumentPickerAsset,
  "uri" | "name" | "mimeType" | "size" | "file"
>;

/**
 * A file chosen in the phone's files, in the shape of a picked photo: `toUploadSource` and every
 * caller take both. A picture keeps `type: "image"` (a video `"video"`); a PDF has no picture
 * (`isDocumentAsset`), so lists show it as a file, never as an image. No width / height (0).
 */
export function fromDocument(doc: ChosenDocument): PickedAsset {
  const name = doc.name || doc.uri.split("/").pop() || "file";
  const mime = mimeOfFile(name, doc.mimeType);
  return {
    uri: doc.uri,
    width: 0,
    height: 0,
    fileName: name,
    type: mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : null,
    ...(mime ? { mimeType: mime } : {}),
    ...(typeof doc.size === "number" ? { fileSize: doc.size } : {}),
    ...(doc.file ? { file: doc.file } : {}),
  };
}

/** A picked file that is neither a picture nor a video (a PDF): shown by its name, not drawn. */
export function isDocumentAsset(
  asset: Pick<PickedAsset, "uri" | "fileName" | "mimeType">,
): boolean {
  const name = asset.fileName ?? asset.uri.split("/").pop() ?? "";
  const mime = mimeOfFile(name, asset.mimeType);
  return !mime.startsWith("image/") && !mime.startsWith("video/");
}

export interface DocumentPickOptions {
  /**
   * The place's accepted types (the website's `accept` list or mime types, `image/*` too): the
   * picker shows those. Some apps (a cloud drive) ignore the filter, so the caller still checks the
   * file with the place's own rule (`checkEvidenceFile`, `acceptsMime`) and says why it is refused.
   */
  types: string | readonly string[];
  /** Several files at once (the proofs of a claim). */
  multiple?: boolean;
}

/**
 * "Choisir un fichier": files from the phone's storage (Files, Downloads, a drive), next to the
 * photos of `pickFiles`. Needs no permission; `[]` when cancelled. Works in Expo Go and in the
 * browser preview (a file input) too. The file is copied into the app's cache first, so the upload
 * reads it at once.
 */
export async function pickDocuments(options: DocumentPickOptions): Promise<PickedAsset[]> {
  const types = documentTypes(options.types);
  const r = await DocumentPicker.getDocumentAsync({
    type: types.length > 0 ? types : "*/*",
    multiple: options.multiple ?? false,
    copyToCacheDirectory: true,
    // the browser preview: the file itself is enough (no base64 copy of it in memory)
    base64: false,
  });
  if (r.canceled || !r.assets?.length) return [];
  return r.assets.map(fromDocument);
}
