"use client";

/**
 * The ending card's body (the card shell and its title are the step stack's): the buyer's
 * "Compte créé" or the store's "Vérifiez votre boutique", from the sign-up result.
 */
import { BuyerEnding } from "./BuyerEnding";
import { StoreEnding } from "./StoreEnding";
import { useSignupFlow } from "../../hooks/useSignupFlow";

export function DoneStep() {
  const { state, derived, actions } = useSignupFlow();
  const result = state.result;
  if (!result) return null;
  if (result.accountType === "store" && result.storeChallenge) {
    return (
      <StoreEnding
        challenge={result.storeChallenge}
        fallbackHandle={derived.store?.handle ?? null}
        verification={state.storeVerification}
        onVerify={() => void actions.verifyStore()}
      />
    );
  }
  return <BuyerEnding email={state.fields.email} emailSent={result.emailSent} />;
}
