/**
 * The proof locker "Mes preuves" and the in-app recorder (project-context 14; no drawing, built in
 * the look of "Mes commandes"). The page `/proofs`; for the other features: the order page's block,
 * the pack mode's "Filmer l'emballage", "Depuis mes preuves" for a claim or a proof of purchase, the
 * link in "Mes commandes".
 */
export { ProofsScreen } from "./components/ProofsScreen";
export { OrderProofs } from "./components/OrderProofs";
export { PackRecorder } from "./components/PackRecorder";
export { FromLocker, ProofPicker, type ProofPickerProps } from "./components/ProofPicker";
export { ProofsLink } from "./components/ProofsLink";
export type { PickableFile } from "./api";
