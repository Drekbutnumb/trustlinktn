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

export async function publishEntry(
  claimId: string,
  entryType: EntryType,
  text: string,
  assets: readonly PickedAsset[],
  kept: readonly string[] = [],
): Promise<void> {
  const files = await Promise.all(assets.map((asset) => toUploadSource(asset)));
  await postEntry(claimId, entryType, text, files as unknown as File[], kept);
}
