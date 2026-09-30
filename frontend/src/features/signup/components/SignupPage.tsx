"use client";

/**
 * The sign-up page (docs/design/signup-desktop.dc.html): the step stack ("paper" cards) on the
 * left, the live monitor on the right, the dev-only demo box floating above. One flow state
 * for all three (hooks/useSignupFlow.tsx).
 */
import { DemoBox } from "@/features/demo";

import { SignupFlowProvider, useSignupFlow } from "../hooks/useSignupFlow";
import { toE164 } from "../rules";
import { Monitor } from "./monitor/Monitor";
import { StepStack } from "./StepStack";

function SignupDemoBox() {
  const { state, actions } = useSignupFlow();
  return (
    <DemoBox
      phone={state.phone ? toE164(state.phone) : null}
      onFillCode={state.step === "code" ? actions.setCode : undefined}
      onReset={actions.reset}
    />
  );
}

export function SignupPage() {
  return (
    <SignupFlowProvider>
      <div className="flex w-full flex-col items-stretch justify-between gap-10 px-4 pt-8 pb-20 lg:flex-row lg:items-start lg:gap-10 lg:px-10 lg:pt-11 2xl:gap-16 2xl:px-16">
        <section className="flex w-full min-w-0 flex-col gap-[22px] lg:max-w-[680px] lg:flex-1">
          <StepStack />
        </section>
        <aside className="sticky top-24 hidden shrink-0 self-start lg:block lg:w-[420px] xl:w-[460px] 2xl:w-[520px]">
          <Monitor />
        </aside>
      </div>
      <SignupDemoBox />
    </SignupFlowProvider>
  );
}
