import { fromDocument, type PickedAsset } from "@/lib/api/files";
import { ROUTES } from "@/lib/routes";

export interface SharedFile {
  path: string | null;
  mimeType: string | null;
  fileName: string | null;
  size: number | null;
  width: number | null;
  height: number | null;
}

export interface SharedContent {
  text?: string | null;
  webUrl?: string | null;
  files?: readonly SharedFile[] | null;
}

export type ShareTarget = { kind: "check"; q: string } | { kind: "proofs"; files: PickedAsset[] };

export const SHARED_TEXT_MAX = 500;
export const SHARED_FILES_FRESH_MS = 30 * 60_000;
export const SHARED_FILES_MAX = 10;

const LINK = /https?:\/\/[^\s<>"']+/i;

export function sharedFileAsset(file: SharedFile): PickedAsset | null {
  if (!file.path) return null;
  const asset = fromDocument({
    uri: file.path,
    name: file.fileName ?? "",
    mimeType: file.mimeType ?? undefined,
    size: file.size ?? undefined,
  });
  return { ...asset, width: file.width ?? 0, height: file.height ?? 0 };
}

export function shareTarget(content: SharedContent | null | undefined): ShareTarget | null {
  if (!content) return null;
  const files = (content.files ?? [])
    .map(sharedFileAsset)
    .filter((f): f is PickedAsset => f !== null)
    .slice(0, SHARED_FILES_MAX);
  if (files.length > 0) return { kind: "proofs", files };
  const url = content.webUrl?.trim();
  if (url) return { kind: "check", q: url.slice(0, SHARED_TEXT_MAX) };
  const text = content.text?.trim();
  if (!text) return null;
  const link = LINK.exec(text)?.[0];
  return { kind: "check", q: (link ?? text).slice(0, SHARED_TEXT_MAX) };
}

export function checkHref(q: string): string {
  return `${ROUTES.check}?q=${encodeURIComponent(q)}`;
}

let pending: { files: PickedAsset[]; at: number } | null = null;

export function holdSharedFiles(files: readonly PickedAsset[], now: number = Date.now()): void {
  pending = files.length > 0 ? { files: [...files], at: now } : null;
}

export function takeSharedFiles(now: number = Date.now()): PickedAsset[] {
  const held = pending;
  pending = null;
  if (!held || now - held.at > SHARED_FILES_FRESH_MS) return [];
  return held.files;
}
