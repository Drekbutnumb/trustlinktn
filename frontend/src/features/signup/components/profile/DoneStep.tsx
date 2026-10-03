"use client";

/**
 * The ending card's body (the card shell and its title are the step stack's): the buyer's
 * "Compte créé", the "Vérifiez votre boutique" of a store with a page elsewhere (the code in its
 * bio, or a screenshot) or the "Confirmez votre e-mail" of a store born here, from the sign-up
 * result.
 */
import { BuyerEnding } from "./BuyerEnding";
import { NativeStoreEnding } from "./NativeStoreEnding";
import { StoreEnding } from "./StoreEnding";
import { useSignupFlow } from "../../hooks/useSignupFlow";

export function DoneStep() {
  const { state, derived, actions } = useSignupFlow();
  const result = state.result;
  if (!result) return null;
  if (result.accountType === "store" && result.storeKind === "here") {
    return (
      <NativeStoreEnding
        name={result.nativeStore?.name ?? state.fields.storeName.trim()}
        email={state.fields.email}
        emailSent={result.emailSent}
        check={state.emailCheck}
        onCheck={() => void actions.checkEmail()}
      />
    );
  }
  if (result.accountType === "store" && result.storeChallenge) {
    return (
      <StoreEnding
        challenge={result.storeChallenge}
        fallbackHandle={derived.store?.handle ?? null}
        verification={state.storeVerification}
        onVerify={() => void actions.verifyStore()}
        shot={state.shot}
        onChooseShot={actions.chooseShot}
        onRemoveShot={actions.removeShot}
        onSubmitShot={actions.submitShot}
      />
    );
  }
  return <BuyerEnding email={state.fields.email} emailSent={result.emailSent} />;
}
