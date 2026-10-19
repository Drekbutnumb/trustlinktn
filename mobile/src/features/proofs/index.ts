import { pickableFiles, type PickableFile } from "./api";
import { filesOfPurchase } from "./logic";

export { ProofsScreen } from "./components/ProofsScreen";
export { OrderProofs } from "./components/OrderProofs";
export { PackRecorder } from "./components/PackRecorder";
export { FromLocker, ProofPicker, type ProofPickerProps } from "./components/ProofPicker";
export { ProofsLink } from "./components/ProofsLink";
export { storeLinkOf } from "./logic";
export type { PickableFile } from "./api";

export async function keptFilesOf(purchaseId: string): Promise<PickableFile[]> {
  return filesOfPurchase(await pickableFiles({}), purchaseId);
}
