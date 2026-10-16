/**
 * The proof locker "Mes preuves" and the in-app recorder on the phone (website
 * frontend/src/features/proofs; no drawing, built in the look of "Mes commandes"). The screen
 * `/proofs`; for the other features: the order page's block, the pack mode's "Filmer l'emballage",
 * "Depuis mes preuves" for a claim, a reply or a proof of purchase, the link in "Mes commandes",
 * and what a claim opened from a purchase takes (`?proofs=`).
 */
import { pickableFiles, type PickableFile } from "./api";
import { filesOfPurchase } from "./logic";

export { ProofsScreen } from "./components/ProofsScreen";
export { OrderProofs } from "./components/OrderProofs";
export { PackRecorder } from "./components/PackRecorder";
export { FromLocker, ProofPicker, type ProofPickerProps } from "./components/ProofPicker";
export { ProofsLink } from "./components/ProofsLink";
export { storeLinkOf } from "./logic";
export type { PickableFile } from "./api";

/** A purchase's files a claim takes at once (`/disputes/new?proofs=<purchase>`): ten at most. */
export async function keptFilesOf(purchaseId: string): Promise<PickableFile[]> {
  return filesOfPurchase(await pickableFiles({}), purchaseId);
}
