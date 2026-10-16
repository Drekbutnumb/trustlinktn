"use client";

/**
 * The verification window of the new-store page (drawing start-desktop, `the verification
 * window`): a modal over the page, three columns: the steps on the left, the current screen in
 * the middle, the small copy of the store's own page on the right.
 *
 * `store.verification.state` drives it (`view.ts`): a store with a page elsewhere publishes a code
 * and we read the page (or a moderator reads a screenshot); a store born here confirms its e-mail
 * with six code boxes. Every action calls the API, then `refresh()`; the page hands the new store
 * back through the props. "Plus tard", the X, Escape and a click outside call `onClose` (the lock
 * stays); "Passer à la mise en route" after the seal calls `onDone`.
 */
import type { Variants } from "motion/react";
import { useTranslations } from "next-intl";
import { useId, useState, type ReactNode } from "react";

import { Icon, ModalLayer, ModalRoot, VisuallyHidden, useModalContext } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { CSSVarStyle } from "@/lib/css-vars";
import { cn, focusRing } from "@/lib/utils";

import { Kicker, usePageText, useStoreName, WindowButton } from "./bits";
import { CheckingScreen } from "./CheckingScreen";
import { CodeScreen } from "./CodeScreen";
import { CODE_LENGTH, WINDOW_ICONS } from "./data";
import { DoneScreen } from "./DoneScreen";
import { MailScreen } from "./MailScreen";
import { NotFoundScreen } from "./NotFoundScreen";
import { PageMock } from "./PageMock";
import { StatusScreen } from "./StatusScreen";
import { useNow } from "./useNow";
import {
  useWindowFlow,
  type WindowAction,
  type WindowError,
  type WindowFlow,
} from "./useWindowFlow";
import { currentStep, kindOf, stepCount, stepsOf, type WindowView } from "./view";
import styles from "./window.module.css";
import { WindowSide } from "./WindowSide";
import { MODERATOR_HREF, tintVars } from "../../data";
import type { VerificationWindowProps } from "../../types";

/** The drawing's entrance (`tk-box`: tl-up .35s); nothing moves under reduced motion. */
const boxMotion: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0 },
};

export function VerificationWindow(props: VerificationWindowProps) {
  const { open, onClose } = props;
  return (
    <ModalRoot
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <WindowLayer {...props} />
    </ModalRoot>
  );
}

function WindowLayer(props: VerificationWindowProps) {
  const t = useTranslations("setup.window");
  const kind = kindOf(props.store);
  const style: CSSVarStyle = {
    "--sc": kind === "here" ? "var(--step-blue)" : "var(--step-amber)",
    ...tintVars(props.details.tint),
  };
  return (
    <ModalLayer
      variants={boxMotion}
      aria-label={t("dialogLabel")}
      data-kind={kind}
      frameClassName="items-center justify-center p-6 max-sm:p-0"
      backdropClassName="bg-screen/62"
      className={cn(
        styles.box,
        "grid h-[min(720px,100%)] w-[min(1210px,100%)] grid-cols-[262px_minmax(0,1fr)_318px] overflow-hidden rounded-[24px] border border-line-hi bg-paper text-text",
        "max-[1100px]:grid-cols-[296px_minmax(0,1fr)] max-[760px]:grid-cols-1 max-sm:h-full max-sm:rounded-none max-sm:border-0",
      )}
      style={style}
    >
      <WindowContent {...props} />
    </ModalLayer>
  );
}

function WindowContent({
  store,
  details,
  refresh,
  onClose,
  onDone,
  nativeLimits,
}: VerificationWindowProps) {
  const t = useTranslations("setup.window");
  const { ids } = useModalContext("VerificationWindow");
  const flow = useWindowFlow(store, refresh);
  const kind = kindOf(store);
  const name = useStoreName(store, details);
  const pageText = usePageText(store);
  const hintId = useId();
  // The screen the window opened on is not announced; every later one is.
  const [firstView] = useState(flow.view);

  const { view } = flow;
  const verification = store.verification;
  const code = verification.code ?? flow.lastCode ?? "";
  const steps = stepsOf(kind, view);
  const kicker =
    view === "done"
      ? t("kickerDone")
      : t("kickerStep", { n: currentStep(kind, view) + 1, total: stepCount(kind) });
  const title = t(`titles.${view}`);

  const { text: errorText, now } = useErrorText(flow.error, flow.maxMb);
  const hint = errorText ?? hintOf(view, flow, t);
  const warn = Boolean(errorText) || (view === "mail" && flow.code.length < CODE_LENGTH);
  const blocked = (action: WindowAction) => isBlocked(flow.error, action, now);

  let body: ReactNode;
  switch (view) {
    case "code":
      body = (
        <CodeScreen
          pageText={pageText}
          code={code}
          expiresAt={verification.expires_at}
          copied={flow.copied}
          onCopy={() => void flow.copy()}
          place={flow.place}
          onPlace={flow.setPlace}
        />
      );
      break;
    case "checking":
      body = <CheckingScreen pageText={pageText} code={code} />;
      break;
    case "notfound":
      body = (
        <NotFoundScreen
          shot={flow.shot}
          sending={flow.busy === "shot"}
          progress={flow.progress}
          maxMb={flow.maxMb}
          onPick={flow.pickShot}
          onDrop={flow.dropShot}
        />
      );
      break;
    case "mail":
      body = (
        <MailScreen
          emailHint={verification.email_hint}
          name={name}
          code={flow.code}
          onCode={flow.setCode}
          onComplete={(value) => {
            if (!blocked("code")) void flow.confirmCode(value);
          }}
          checking={flow.busy === "code"}
          invalid={flow.error?.line === "email_code_invalid"}
          resent={flow.resent}
          resending={flow.busy === "resend"}
          onResend={() => {
            if (!blocked("resend")) void flow.resend();
          }}
          describedBy={hintId}
        />
      );
      break;
    case "done":
      body = <DoneScreen kind={kind} name={name} details={details} limits={nativeLimits ?? null} />;
      break;
    default:
      body = (
        <StatusScreen
          view={view}
          reason={verification.refused_reason}
          challengeId={verification.state === "refused" ? verification.challenge_id : null}
        />
      );
  }

  return (
    <>
      <WindowSide kind={kind} steps={steps} store={store} details={details} name={name} />

      <div className="flex min-h-0 min-w-0 flex-col" data-view={view}>
        <div className="flex items-center gap-2.5 border-b border-line2 ps-6 pe-[18px] pt-4 pb-3.5">
          <div className="min-w-0 flex-1">
            <Kicker data-slot="window-kicker">{kicker}</Kicker>
            <h3
              id={ids.description}
              className="m-0 mt-[3px] font-display text-[21px] font-bold tracking-[-0.01em]"
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            title={t("closeHint")}
            className={cn(
              "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-line bg-transparent text-text transition-colors duration-200 hover:border-line-hi hover:bg-panel2",
              focusRing,
            )}
          >
            <Icon name={WINDOW_ICONS.close} size={13} strokeWidth={2.6} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-[22px]">{body}</div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line2 ps-6 pe-[18px] pt-3 pb-3.5">
          <span
            id={hintId}
            data-slot="window-hint"
            data-tone={warn ? "warn" : "muted"}
            className={cn("min-w-0 flex-1 text-[12.5px]", warn ? "text-warn-text" : "text-muted")}
          >
            {hint}
          </span>
          <Footer
            view={view}
            flow={flow}
            blocked={blocked}
            canRenew={Boolean(store.profile?.url)}
            onClose={onClose}
            onDone={onDone}
          />
        </div>
      </div>

      <PageMock
        kind={kind}
        view={view}
        store={store}
        details={details}
        name={name}
        place={flow.place}
        code={code || null}
      />

      <VisuallyHidden role="status" aria-live="polite" data-slot="window-live">
        {errorText ?? (view !== firstView ? title : "")}
      </VisuallyHidden>
    </>
  );
}

/* ---------- the footer ---------- */

interface FooterProps {
  view: WindowView;
  flow: WindowFlow;
  blocked: (action: WindowAction) => boolean;
  canRenew: boolean;
  onClose: () => void;
  onDone: () => void;
}

/** "Plus tard" while something is left to do (drawing `w.canLater`), then the step's button. */
function Footer({ view, flow, blocked, canRenew, onClose, onDone }: FooterProps) {
  const t = useTranslations("setup.window");
  const later =
    view !== "checking" && view !== "done" && view !== "review" ? (
      <WindowButton look="ghost" onClick={onClose}>
        {t("later")}
      </WindowButton>
    ) : null;

  let primary: ReactNode;
  switch (view) {
    case "code":
      primary = (
        <WindowButton
          data-autofocus=""
          off={flow.busy !== null || blocked("check")}
          onClick={() => void flow.check()}
        >
          {t("actions.check")}
        </WindowButton>
      );
      break;
    case "checking":
      primary = (
        <WindowButton data-autofocus="" off>
          {t("actions.checking")}
        </WindowButton>
      );
      break;
    case "notfound":
      primary = flow.shot ? (
        <WindowButton
          data-autofocus=""
          off={flow.busy !== null || blocked("shot")}
          onClick={() => void flow.sendShot()}
        >
          {t("actions.send")}
        </WindowButton>
      ) : (
        <WindowButton
          data-autofocus=""
          off={flow.busy !== null || blocked("check")}
          onClick={() => void flow.check()}
        >
          {t("actions.retry")}
        </WindowButton>
      );
      break;
    case "mail":
      primary = (
        <WindowButton
          data-autofocus=""
          off={flow.code.length < CODE_LENGTH || flow.busy !== null || blocked("code")}
          onClick={() => void flow.confirmCode()}
        >
          {t("actions.confirm")}
        </WindowButton>
      );
      break;
    case "done":
      primary = (
        <WindowButton data-autofocus="" onClick={onDone}>
          {t("actions.continue")}
        </WindowButton>
      );
      break;
    case "review":
      primary = (
        <WindowButton data-autofocus="" onClick={onClose}>
          {t("close")}
        </WindowButton>
      );
      break;
    case "taken":
      primary = (
        <Link
          href={MODERATOR_HREF}
          data-autofocus=""
          className={cn(
            styles.go,
            "inline-flex h-[42px] items-center justify-center rounded-tile px-5 font-display text-[14.5px] font-bold whitespace-nowrap",
            focusRing,
          )}
        >
          {t("actions.moderator")}
        </Link>
      );
      break;
    default:
      primary = (
        <WindowButton
          data-autofocus=""
          off={!canRenew || flow.busy !== null || blocked("renew")}
          onClick={() => void flow.renew()}
        >
          {t("actions.newCode")}
        </WindowButton>
      );
  }

  return (
    <>
      {later}
      {primary}
    </>
  );
}

type WindowT = ReturnType<typeof useTranslations<"setup.window">>;

/** The footer line when nothing went wrong (drawing `w.hint`). */
function hintOf(view: WindowView, flow: WindowFlow, t: WindowT): string {
  switch (view) {
    case "code":
    case "refused":
    case "renew":
    case "start":
      return t("hints.code");
    case "notfound":
      return t("hints.notfound");
    case "mail":
      return flow.code.length < CODE_LENGTH ? t("hints.mail") : "";
    case "done":
      return t("hints.done");
    default:
      return "";
  }
}

/* ---------- errors ---------- */

/** An action waiting out a `rate_limited` delay. */
function isBlocked(error: WindowError | null, action: WindowAction, now: number): boolean {
  return (
    error?.action === action &&
    error.line === "rate_limited" &&
    error.retryUntil !== null &&
    error.retryUntil > now
  );
}

/**
 * The error as one line, with the time left on a rate limit (null once it has run out), and the
 * clock it was read with (the buttons waiting out the same delay use it).
 */
function useErrorText(
  error: WindowError | null,
  maxMb: number,
): { text: string | null; now: number } {
  const t = useTranslations("setup.window.errors");
  const counting = error?.line === "rate_limited" && error.retryUntil !== null;
  const now = Math.max(useNow(1000, counting), error?.at ?? 0);
  if (!error) return { text: null, now };
  if (error.line === "rate_limited") {
    if (error.retryUntil === null) return { text: t("rate_limited_later"), now };
    const seconds = Math.ceil((error.retryUntil - now) / 1000);
    if (seconds <= 0) return { text: null, now };
    const time =
      seconds <= 60 ? t("seconds", { n: seconds }) : t("minutes", { n: Math.ceil(seconds / 60) });
    return { text: t("rate_limited", { time }), now };
  }
  if (error.line === "file_too_large") return { text: t("file_too_large", { max: maxMb }), now };
  return { text: t(error.line), now };
}
