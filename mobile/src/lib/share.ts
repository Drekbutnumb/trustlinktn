/**
 * "Partager vers TrustLinkTN" (Android's share sheet, from Instagram, Facebook, TikTok, the gallery,
 * the files): what a share opens. The share itself is read by the app frame (features/shell
 * `ShareReceiver`, expo-share-intent); here only the rules, without the phone (tested in
 * __tests__/share.test.ts):
 *
 * - a link or a text opens Vérifier with it (`/check?q=`, the box runs it: a store's link gives its
 *   report, a number its private report, words the "what to type" help);
 * - pictures, videos or PDFs become the proofs of a new claim (`/disputes/new`): a screenshot of a
 *   conversation, a receipt, the photo of what came. They wait here (`holdSharedFiles`) until the
 *   claim flow takes them (`takeSharedFiles`), signing in first if needed; after 30 minutes they
 *   are dropped.
 */
import { fromDocument, type PickedAsset } from "@/lib/api/files";
import { ROUTES } from "@/lib/routes";

/** One file of a share (expo-share-intent's `ShareIntentFile`, the parts read here). */
export interface SharedFile {
  path: string | null;
  mimeType: string | null;
  fileName: string | null;
  size: number | null;
  width: number | null;
  height: number | null;
}

/** What a share carries (expo-share-intent's `ShareIntent`, the parts read here). */
export interface SharedContent {
  text?: string | null;
  webUrl?: string | null;
  files?: readonly SharedFile[] | null;
}

/** Where a share goes: Vérifier with a text, or the claim's proofs with files. */
export type ShareTarget = { kind: "check"; q: string } | { kind: "proofs"; files: PickedAsset[] };

/** The longest text Vérifier's box takes from a share (the rest is cut). */
export const SHARED_TEXT_MAX = 500;
/** How long shared files wait for the claim flow. */
export const SHARED_FILES_FRESH_MS = 30 * 60_000;
/** The most files one share adds to a claim (the claim flow checks each file again). */
export const SHARED_FILES_MAX = 10;

const LINK = /https?:\/\/[^\s<>"']+/i;

/** A shared file as a picked one (the claim's proofs take it like a photo from the gallery). */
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

/** What a share opens, or null when it carries nothing the app reads. */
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
  // "Regarde cette page https://www.instagram.com/x?igsh=…": the link is what Vérifier checks
  const link = LINK.exec(text)?.[0];
  return { kind: "check", q: (link ?? text).slice(0, SHARED_TEXT_MAX) };
}

/** Vérifier with this text in its box (it runs at once, then leaves the route). */
export function checkHref(q: string): string {
  return `${ROUTES.check}?q=${encodeURIComponent(q)}`;
}

let pending: { files: PickedAsset[]; at: number } | null = null;

/** Keeps shared files for the claim flow (a newer share replaces an older one not taken yet). */
export function holdSharedFiles(files: readonly PickedAsset[], now: number = Date.now()): void {
  pending = files.length > 0 ? { files: [...files], at: now } : null;
}

/** The shared files waiting for a claim, once (`[]` when none, or when they waited too long). */
export function takeSharedFiles(now: number = Date.now()): PickedAsset[] {
  const held = pending;
  pending = null;
  if (!held || now - held.at > SHARED_FILES_FRESH_MS) return [];
  return held.files;
}
