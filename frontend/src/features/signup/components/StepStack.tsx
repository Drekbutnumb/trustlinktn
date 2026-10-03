"use client";

/**
 * The left column of the sign-up page (docs/design/signup-desktop.dc.html): the red eyebrow, the
 * headline of the current step, then the accordion. The three steps are always visible: a done
 * step folds into a green strip with what was given, the current one is an open card, the ones
 * ahead are dashed strips with a padlock. One connector line joins two items (green below a
 * done step, dashed before). Once the account exists the ending card opens after them.
 */
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Icon, Mono } from "@/components/ui";

import { useSignupFlow } from "../hooks/useSignupFlow";
import { formatFullPhone } from "../rules";
import type { AccountType, SignupState, StoreKind } from "../types";
import { DoneStep } from "./profile/DoneStep";
import { ProfileStep } from "./profile/ProfileStep";
import styles from "./signup.module.css";
import { AccountExists } from "./steps/AccountExists";
import { CodeStep } from "./steps/CodeStep";
import { STACK_STEPS, stepStatus, type StackStepId } from "./steps/data";
import { NextStrip } from "./steps/NextStrip";
import { PhoneStep } from "./steps/PhoneStep";
import { StepCard } from "./steps/StepCard";
import { StepError } from "./steps/StepError";
import { StepStrip } from "./steps/StepStrip";

/** Which ending card: a buyer's, a store with a page (its code), a store born here (its e-mail). */
function endingKind(
  accountType: AccountType,
  storeKind: StoreKind | null,
): "buyer" | "store" | "native" {
  if (accountType !== "store") return "buyer";
  return storeKind === "here" ? "native" : "store";
}

/** `@handle` keeps its reading order inside an Arabic sentence. */
const handleTag = (chunks: ReactNode) => <bdi dir="ltr">{chunks}</bdi>;

export function StepStack() {
  const t = useTranslations("signup.stack");
  const { state, actions } = useSignupFlow();
  const total = STACK_STEPS.length;
  const ending = state.step === "done" ? state.result : null;

  function headline() {
    switch (state.step) {
      case "phone":
        return t("headline.phone");
      case "code":
        return t("headline.code");
      case "profile":
        return t("headline.profile");
      case "done":
        return ending?.accountType === "store"
          ? t("headline.doneStore")
          : t.rich("headline.doneBuyer", {
              nickname: ending?.nickname ?? state.fields.nickname,
              handle: handleTag,
            });
    }
  }

  function body(id: StackStepId) {
    switch (id) {
      case "phone":
        // Back on a number already typed ("Modifier", expired session): ready to edit it.
        return <PhoneStep autoFocus={state.phone.length > 0} />;
      case "code":
        return <CodeStep />;
      case "profile":
        return <ProfileStep />;
    }
  }

  function strip(id: StackStepId) {
    switch (id) {
      case "phone":
        return (
          <StepStrip
            name={t("steps.phone.name")}
            value={<Mono>{formatFullPhone(state.phone)}</Mono>}
          >
            <span className="inline-flex h-[22px] shrink-0 items-center gap-[5px] rounded-[11px] border border-line bg-panel2 px-[9px] text-[11.5px] font-bold tracking-[.01em] text-muted">
              <Icon name="lock" size={11} strokeWidth={2.6} />
              {t("encrypted")}
            </span>
            {state.step !== "done" ? (
              <button
                type="button"
                onClick={actions.changeNumber}
                aria-label={t("editLabel")}
                className="h-9 shrink-0 rounded-sm border-0 bg-transparent px-3 text-[13.5px] font-bold text-text underline decoration-red decoration-2 underline-offset-4"
              >
                {t("edit")}
              </button>
            ) : null}
          </StepStrip>
        );
      case "code":
        return <StepStrip name={t("steps.code.name")} value={t("steps.code.done")} />;
      case "profile":
        return (
          <StepStrip
            name={t("steps.profile.name")}
            value={t.rich("steps.profile.done", {
              nickname: ending?.nickname ?? state.fields.nickname,
              type: ending?.accountType ?? state.accountType,
              handle: handleTag,
            })}
          />
        );
    }
  }

  function next(id: StackStepId, number: number) {
    // The first step is never ahead of the flow.
    if (id === "phone") return null;
    return <NextStrip number={number} name={t(`steps.${id}.name`)} hint={t(`steps.${id}.hint`)} />;
  }

  return (
    <>
      <div className="flex flex-col gap-2.5">
        <span className="flex items-center gap-2 font-mono text-[12px] font-semibold tracking-[.12em] text-red-text uppercase">
          <span aria-hidden="true" className="size-[7px] tl-pulse rounded-[4px] bg-red" />
          {t("eyebrow")}
        </span>
        <h1
          data-slot="signup-headline"
          className="m-0 font-display text-[44px] leading-[1.05] font-bold tracking-[-0.03em]"
        >
          {headline()}
        </h1>
      </div>

      <ol aria-label={t("stepsLabel")} className="m-0 flex list-none flex-col gap-3.5 p-0">
        {STACK_STEPS.map((step, index) => {
          const status = stepStatus(index, state.step);
          const number = index + 1;
          return (
            <li
              key={step.id}
              data-step={step.id}
              data-status={status}
              aria-current={status === "active" ? "step" : undefined}
              className="relative"
            >
              {index > 0 ? <Connector done={status !== "next"} /> : null}
              {status === "done" ? strip(step.id) : null}
              {status === "next" ? next(step.id, number) : null}
              {status === "active" ? (
                <StepCard
                  number={number}
                  title={t(`steps.${step.id}.title`)}
                  meta={t("stepOf", { n: number, total })}
                  gapClassName={step.gapClassName}
                  footer={<CardFooter state={state} step={step.id} />}
                >
                  {body(step.id)}
                </StepCard>
              ) : null}
            </li>
          );
        })}
        {ending ? (
          <li data-step="done" data-status="active" aria-current="step" className="relative">
            <Connector done />
            <StepCard
              number={null}
              title={t(`ending.${endingKind(ending.accountType, ending.storeKind)}`)}
              meta={t("finished")}
            >
              <DoneStep />
            </StepCard>
          </li>
        ) : null}
      </ol>
    </>
  );
}

/** Under the open card's body: the sign-in notice (profile step) or the step's error. */
function CardFooter({ state, step }: { state: SignupState; step: StackStepId }) {
  // The code card shows the notice in place of its expiry row.
  if (state.accountExists && step === "profile") return <AccountExists />;
  return <StepError code={state.formError} retryAt={state.rateLimitedUntil} />;
}

function Connector({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-slot="step-connector"
      data-done={done}
      className={styles.connector}
    />
  );
}
