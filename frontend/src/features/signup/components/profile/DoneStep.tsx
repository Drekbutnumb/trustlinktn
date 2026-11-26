"use client";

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
        onWithdraw={actions.withdrawStore}
        shot={state.shot}
        onChooseShot={actions.chooseShot}
        onRemoveShot={actions.removeShot}
        onSubmitShot={actions.submitShot}
      />
    );
  }
  return <BuyerEnding email={state.fields.email} emailSent={result.emailSent} />;
}
