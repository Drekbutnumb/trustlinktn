/**
 * The dispute's calls on the phone: the website's calls are shared whole (`web/api.ts`); this adds
 * the one step only the phone has, files picked on the phone (camera, gallery or a screenshot
 * pasted from the clipboard) turned into the upload sources the shared `postEntry` sends
 * (`uploadEvidence` for each, then the entry).
 */
import { toUploadSource, type PickedAsset } from "@/lib/api";

import { postEntry, type EntryType } from "./web/api";

export {
  answerSettlement,
  appealOutcome,
  draftReply,
  getStoreLevel,
  isFollowing,
  previewPublicText,
  proposeSettlement,
  publicProofUrl,
  setFollowing,
  translateText,
  type EntryType,
} from "./web/api";

/**
 * Upload the picked proofs, then post the entry with them (an entry always carries a proof).
 * `kept`: the evidence ids of files kept in "Mes preuves" (the same files, no re-upload).
 */
export async function publishEntry(
  claimId: string,
  entryType: EntryType,
  text: string,
  assets: readonly PickedAsset[],
  kept: readonly string[] = [],
): Promise<void> {
  const files = await Promise.all(assets.map((asset) => toUploadSource(asset)));
  // The shared call types its files as browser `File`s; an upload source is the same Blob with a name.
  await postEntry(claimId, entryType, text, files as unknown as File[], kept);
}
