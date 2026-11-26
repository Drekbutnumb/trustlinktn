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

export async function toUploadSource(asset: PickedAsset): Promise<UploadSource> {
  const name = asset.fileName ?? asset.uri.split("/").pop() ?? "file";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const type = asset.mimeType ?? EXT_MIME[ext] ?? "application/octet-stream";
  const raw = await readBlob(asset.uri);
  return Object.assign(retype(raw, type), { name }) as UploadSource;
}

export function readBlob(uri: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      const local = xhr.status === 0;
      if ((local || (xhr.status >= 200 && xhr.status < 300)) && xhr.response) resolve(xhr.response as Blob);
      else reject(new TypeError(`file not readable (${xhr.status})`));
    };
    xhr.onerror = () => reject(new TypeError("file not readable"));
    xhr.responseType = "blob";
    xhr.open("GET", uri, true);
    xhr.send(null);
  });
}

export function retype(raw: Blob, type: string): Blob {
  return raw.type === type ? raw : raw.slice(0, raw.size, type);
}

export interface PickOptions {
  multiple?: boolean;
  videos?: boolean;
  camera?: boolean;
}

export interface PermissionDenied {
  readonly permission: "camera";
  readonly canAskAgain: boolean;
}

export type PickResult =
  | { readonly status: "picked"; readonly assets: PickedAsset[] }
  | { readonly status: "cancelled" }
  | ({ readonly status: "denied" } & PermissionDenied);

const deniedListeners = new Set<(denied: PermissionDenied) => void>();

export function onPermissionDenied(listener: (denied: PermissionDenied) => void): () => void {
  deniedListeners.add(listener);
  return () => {
    deniedListeners.delete(listener);
  };
}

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

function mimeOfFile(name: string, given: string | null | undefined): string {
  const own = (given ?? "").toLowerCase().trim();
  if (own && own !== "application/octet-stream") return own;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return EXT_MIME[ext] ?? own;
}

export type ChosenDocument = Pick<
  DocumentPicker.DocumentPickerAsset,
  "uri" | "name" | "mimeType" | "size" | "file"
>;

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

export function isDocumentAsset(
  asset: Pick<PickedAsset, "uri" | "fileName" | "mimeType">,
): boolean {
  const name = asset.fileName ?? asset.uri.split("/").pop() ?? "";
  const mime = mimeOfFile(name, asset.mimeType);
  return !mime.startsWith("image/") && !mime.startsWith("video/");
}

export interface DocumentPickOptions {
  types: string | readonly string[];
  multiple?: boolean;
}

export async function pickDocuments(options: DocumentPickOptions): Promise<PickedAsset[]> {
  const types = documentTypes(options.types);
  const r = await DocumentPicker.getDocumentAsync({
    type: types.length > 0 ? types : "*/*",
    multiple: options.multiple ?? false,
    copyToCacheDirectory: true,
    base64: false,
  });
  if (r.canceled || !r.assets?.length) return [];
  return r.assets.map(fromDocument);
}
