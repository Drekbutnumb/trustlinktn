"use client";

/**
 * The live monitor of the sign-up page (docs/design/signup-desktop.dc.html, right column): a
 * glass frame that tilts under the mouse, holding a dark screen that shows, step by step, what
 * happens to what the user types (number -> scrambled value, code, public card vs private rows,
 * the end ticket or store page). Everything comes from the one flow state (`useSignupFlow()`);
 * the screen invents nothing: no code, no number in clear, no verdict.
 */
import { useTranslations } from "next-intl";
import type { MouseEvent } from "react";

import { usePrefersReducedMotion } from "@/components/motion";
import { cn } from "@/lib/utils";

import { CodeScene } from "./CodeScene";
import {
  GLARE_PX_PER_DEG,
  progressState,
  SCREEN_STEPS,
  stepIndex,
  TILT_X_DEG,
  TILT_Y_DEG,
} from "./data";
import { DoneBuyerScene } from "./DoneBuyerScene";
import { DoneStoreScene } from "./DoneStoreScene";
import styles from "./monitor.module.css";
import { PhoneScene } from "./PhoneScene";
import { ProfileScene } from "./ProfileScene";
import { SystemLog, useSystemLog } from "./SystemLog";
import { useSignupFlow } from "../../hooks/useSignupFlow";
import type { EmailCheck, StoreVerification } from "../../types";

const TILT_VARS = ["--tilt-x", "--tilt-y", "--glare-x"] as const;

function resetTilt(el: HTMLElement) {
  for (const name of TILT_VARS) el.style.removeProperty(name);
}

/** Writes the tilt as CSS variables on the frame (no React render per mouse move). */
function applyTilt(event: MouseEvent<HTMLDivElement>) {
  const el = event.currentTarget;
  const box = el.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const x = (event.clientX - box.left) / box.width - 0.5;
  const y = (event.clientY - box.top) / box.height - 0.5;
  const tiltX = -y * TILT_X_DEG;
  const tiltY = x * TILT_Y_DEG;
  el.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
  el.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
  el.style.setProperty("--glare-x", `${(tiltY * GLARE_PX_PER_DEG).toFixed(1)}px`);
}

/** The e-mail check of a store born here, as the store scene's status line says it. */
function nativeSceneStatus(status: EmailCheck["status"]): StoreVerification["status"] {
  return status === "not_yet" ? "failed" : status;
}

const PROGRESS_FILL = { done: "bg-green", current: "bg-red", todo: "bg-line" } as const;

function Scene() {
  const { state, derived } = useSignupFlow();
  switch (state.step) {
    case "phone":
      return <PhoneScene phone={state.phone} focused={state.focus === "phone"} />;
    case "code":
      return (
        <CodeScene
          code={state.code}
          codeState={state.codeState}
          attemptsLeft={state.attemptsLeft}
        />
      );
    case "profile":
      return (
        <ProfileScene
          fields={state.fields}
          accountType={state.accountType}
          nicknameCheck={state.nicknameCheck}
          focus={state.focus}
          phone={state.phone}
          passwordLevel={derived.password.level}
        />
      );
    case "done": {
      const result = state.result;
      const type = result?.accountType ?? state.accountType;
      if (type === "store" && result?.storeKind === "here") {
        return (
          <DoneStoreScene
            native
            handle={result.nativeStore?.name ?? state.fields.storeName.trim()}
            platform="trustlinktn"
            code={null}
            verification={nativeSceneStatus(state.emailCheck.status)}
          />
        );
      }
      if (type === "store") {
        const challenge = result?.storeChallenge ?? null;
        return (
          <DoneStoreScene
            handle={challenge?.handle || derived.store?.handle || ""}
            platform={derived.store?.platform ?? challenge?.platform ?? null}
            code={challenge?.code ?? null}
            verification={state.storeVerification.status}
          />
        );
      }
      return (
        <DoneBuyerScene
          nickname={result?.nickname ?? state.fields.nickname}
          emailSent={result?.emailSent ?? false}
        />
      );
    }
  }
}

export function Monitor() {
  const t = useTranslations("signup.monitor");
  const { state } = useSignupFlow();
  const reduced = usePrefersReducedMotion();
  const logOn = useSystemLog(state.transition, state.step);
  const index = stepIndex(state.step);
  const done = state.step === "done";
  const wrong = state.step === "code" && state.codeState === "wrong";
  const accountType = state.result?.accountType ?? state.accountType;

  return (
    <div
      data-slot="monitor"
      data-step={state.step}
      role="region"
      aria-label={t("label")}
      onMouseMove={reduced ? undefined : applyTilt}
      onMouseLeave={(event) => resetTilt(event.currentTarget)}
      className={cn(
        styles.frame,
        "flex w-full flex-col gap-2.5 rounded-[22px] border border-frame-line p-3",
      )}
    >
      <div
        data-slot="screen"
        data-shake={wrong || undefined}
        className={cn(
          styles.screen,
          wrong && styles.shake,
          "relative h-[580px] overflow-hidden rounded-strip bg-screen text-screen-text",
        )}
      >
        <div
          aria-hidden="true"
          className={cn(styles.overlay, "pointer-events-none absolute inset-0 z-1")}
        />
        <div aria-hidden="true" className={styles.glare} />

        <div className="relative z-2 flex h-[45px] items-center justify-between border-b border-white/7 px-[18px] font-mono text-[11.5px] font-semibold tracking-[.12em] rtl:font-sans rtl:tracking-normal">
          <span className="flex items-center gap-2 text-red-hi">
            <span
              aria-hidden="true"
              className={cn(styles.led, "size-[7px] rounded-full bg-red-hi")}
            />
            {t("live")}
          </span>
          <span data-slot="screen-label" className="text-screen-faint">
            {done ? t("done") : t("step", { step: index + 1, total: SCREEN_STEPS.length })}
          </span>
        </div>

        {wrong ? (
          <div
            aria-hidden="true"
            data-slot="wrong-flash"
            className={cn(
              styles.flash,
              "pointer-events-none absolute inset-0 z-6 flex items-center justify-center",
            )}
          >
            <span className="font-mono text-[15px] font-bold tracking-[.14em] text-(--m-red-soft) rtl:font-sans rtl:tracking-normal">
              {t("wrongFlash", { count: state.attemptsLeft })}
            </span>
          </div>
        ) : null}

        {logOn && state.transition ? (
          <SystemLog
            transitionKey={state.transition.key}
            phone={state.phone}
            emailSent={state.result?.emailSent ?? false}
            storeCode={accountType === "store" && Boolean(state.result?.storeChallenge)}
            nativeStore={accountType === "store" && state.result?.storeKind === "here"}
          />
        ) : null}

        <div className="relative z-2 px-[26px] pt-6">{logOn ? null : <Scene />}</div>
      </div>

      <div className="flex items-center justify-between gap-3 px-2 py-1 text-[13px] text-muted">
        <span>{t("footer")}</span>
        <span aria-hidden="true" data-slot="progress" className="flex gap-[5px]">
          {SCREEN_STEPS.map((id, i) => {
            const fill = progressState(i, state.step);
            return (
              <span
                key={id}
                data-state={fill}
                className={cn("h-[3px] w-[18px] rounded-[2px]", PROGRESS_FILL[fill])}
              />
            );
          })}
        </span>
      </div>
    </div>
  );
}
