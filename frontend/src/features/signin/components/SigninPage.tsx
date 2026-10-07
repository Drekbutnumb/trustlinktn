"use client";

/**
 * The sign-in page (docs/design/signin-desktop.dc.html): full screen, without the site header
 * (the page draws its own minimal frame), the drifting glow and the big crescent behind the
 * glass card, "Pas encore de compte ?" and the storage line under it, the dev-only demo box.
 *
 * One state for the card: the screen (the tabs, "Mot de passe oublié", the welcome), the
 * selected method (the last one used on this device first), how the visitor got in, and what
 * the demo box follows (the number and code boxes of the SMS or reset screens).
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

import { usePrefersReducedMotion } from "@/components/motion";
import { Icon } from "@/components/ui";
import { DemoBox } from "@/features/demo";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { cn, focusRing } from "@/lib/utils";

import { useLastMethod } from "../hooks/useLastMethod";
import { useNextPath } from "../hooks/useNextPath";
import styles from "../signin.module.css";
import { Backdrop } from "./card/Backdrop";
import { methodOf, type SigninMethod, type SigninVia } from "./card/logic";
import { MainView } from "./card/MainView";
import { SigninCard } from "./card/SigninCard";
import { SuccessView } from "./card/SuccessView";
import { TopBar } from "./card/TopBar";
import { ForgotFlow } from "./forgot/ForgotFlow";
import type { DemoTarget } from "./sms/types";

type Screen = "main" | "forgot" | "done";

const NO_DEMO: DemoTarget = { phone: null, fillCode: null };

export function SigninPage() {
  const t = useTranslations("signin.page");
  const reduced = usePrefersReducedMotion();
  const next = useNextPath();
  const [last, saveLast] = useLastMethod();
  const pageRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { status } = useAuth();

  const [screen, setScreen] = useState<Screen>("main");
  const [chosen, setChosen] = useState<SigninMethod | null>(null);
  const [via, setVia] = useState<SigninVia>("password");
  // the sign-in cancelled a pending account deletion: the welcome says the account is back
  const [restored, setRestored] = useState(false);
  const [demo, setDemo] = useState<DemoTarget>(NO_DEMO);
  // "Recommencer" in the demo box: a fresh card (new round = new state below).
  const [round, setRound] = useState(0);

  // Already signed in when the page opens: nothing to do here, straight on to ?next= or home.
  // Only the first known status counts: a sign-in made on this page shows the welcome first.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || status === "unknown") return;
    arrived.current = true;
    if (status === "signed_in") router.replace(next ?? ROUTES.landing);
  }, [status, next, router]);

  // Until the visitor picks one, the tab of the last method used on this device.
  const method: SigninMethod = chosen ?? (last === "sms" ? "sms" : "password");

  const onSignedIn = useCallback(
    (how: SigninVia, wasRestored = false) => {
      arrived.current = true;
      saveLast(methodOf(how));
      setVia(how);
      setRestored(wasRestored);
      setScreen("done");
    },
    [saveLast],
  );
  const onDemoTarget = useCallback((target: DemoTarget) => setDemo(target), []);
  const reset = useCallback(() => {
    setScreen("main");
    setChosen(null);
    setDemo(NO_DEMO);
    setRound((n) => n + 1);
  }, []);

  // The big crescent moves against the mouse (--si-mx / --si-my, -0.5 to 0.5).
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const page = pageRef.current;
    if (!page || reduced || event.pointerType === "touch") return;
    const box = page.getBoundingClientRect();
    page.style.setProperty("--si-mx", ((event.clientX - box.left) / box.width - 0.5).toFixed(3));
    page.style.setProperty("--si-my", ((event.clientY - box.top) / box.height - 0.5).toFixed(3));
  }

  const signUpHref = next ? { pathname: ROUTES.signUp, query: { next } } : ROUTES.signUp;

  return (
    <div
      ref={pageRef}
      data-slot="signin-page"
      onPointerMove={onPointerMove}
      className={cn(styles.page, "relative isolate flex min-h-svh w-full flex-col overflow-hidden")}
    >
      <Backdrop />
      <TopBar backHref={next ?? ROUTES.landing} />

      <main
        id="main"
        className="relative z-[1] flex flex-1 flex-col items-center justify-center gap-5 px-4 pt-10 pb-16 md:py-24"
      >
        <div className={cn(styles.rise, "w-full max-w-[460px]")}>
          <SigninCard key={round} done={screen === "done"}>
            {screen === "main" ? (
              <MainView
                method={method}
                last={last}
                onMethod={setChosen}
                onSignedIn={onSignedIn}
                onForgot={() => setScreen("forgot")}
                onDemoTarget={onDemoTarget}
              />
            ) : screen === "forgot" ? (
              <ForgotFlow
                onSignedIn={() => onSignedIn("reset")}
                onBack={() => setScreen("main")}
                onDemoTarget={onDemoTarget}
              />
            ) : (
              <SuccessView via={via} next={next} restored={restored} />
            )}
          </SigninCard>
        </div>

        {screen === "main" ? (
          <div
            data-slot="no-account"
            className={cn(
              styles.up2,
              "flex flex-wrap items-center justify-center gap-2.5 text-[14.5px] text-muted",
            )}
          >
            {t("noAccount")}
            <Link
              href={signUpHref}
              data-slot="sign-up"
              className={cn(
                styles.soft,
                "flex h-[38px] items-center gap-[7px] rounded-md px-3.5 text-[14.5px] font-bold text-red-text",
                focusRing,
              )}
            >
              {t("signUp")}
              <Icon name="arrowRight" size={14} strokeWidth={2.4} className="rtl:-scale-x-100" />
            </Link>
          </div>
        ) : null}
        <span className="flex items-center gap-2 text-center text-[12px] text-faint">
          <Icon name="lock" size={12} strokeWidth={2.4} className="shrink-0" />
          {t("storage")}
        </span>
      </main>

      <DemoBox phone={demo.phone} onFillCode={demo.fillCode ?? undefined} onReset={reset} />
    </div>
  );
}
