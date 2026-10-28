"use client";

import { useTranslations } from "next-intl";

import { LogoMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { Icon } from "@/components/ui";
import { LanguageSwitch, Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";
import { cn, focusRing } from "@/lib/utils";

import type { SignInState } from "../../signin-logic";
import { Eyebrow } from "../fields";
import { CodeStep } from "./CodeStep";
import { CredentialsStep } from "./CredentialsStep";

export interface ConsoleSignInProps {
  state: SignInState;
  onSubmitCredentials: (email: string, password: string) => void;
  onSubmitCode: (code: string) => void;
  onBack: () => void;
  onEdit?: () => void;
  memberSignInHref?: string;
}

export function ConsoleSignIn({
  state,
  onSubmitCredentials,
  onSubmitCode,
  onBack,
  onEdit,
  memberSignInHref = ROUTES.signIn,
}: ConsoleSignInProps) {
  const t = useTranslations("staffConsole.signin");
  const tc = useTranslations("staffConsole");
  return (
    <div
      className="relative isolate flex min-h-svh w-full flex-col [background:var(--bg-glow),var(--bg-grid)] [background-size:auto,var(--bg-grid-size)]"
      data-testid="console-signin"
      data-step={state.step}
    >
      <div className="relative z-[2] flex items-center justify-between gap-3 px-4 pt-4 md:px-8 md:pt-6">
        <Link
          href={ROUTES.landing}
          aria-label={t("home")}
          className={cn("flex h-10 items-center gap-2.5 rounded-md px-1 text-text no-underline", focusRing)}
        >
          <LogoMark size={28} />
          <span className="font-display text-[18px] font-bold tracking-[-0.02em]">
            TrustLink<span className="text-red-text">TN</span>
          </span>
          <span aria-hidden="true" className="h-5 w-px bg-line" />
          <span className="font-mono text-[11px] font-bold tracking-[0.16em] text-red-text uppercase rtl:tracking-normal">
            {tc("tag")}
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-2.5">
          <LanguageSwitch className="bg-panel" />
          <ThemeToggle label={t("theme")} className="size-10 bg-panel" />
        </div>
      </div>

      <main
        id="main"
        className="relative z-[1] flex flex-1 flex-col items-center justify-center gap-5 px-4 pt-8 pb-16 md:py-16"
      >
        <div className="w-full max-w-[440px] tl-up">
          <div className="relative rounded-xl border border-line bg-paper p-6 shadow-lg sm:p-8">
            <span aria-hidden="true" className="tl-gb" />
            <div className="flex flex-col gap-5">
              {state.step === "credentials" ? (
                <>
                  <div className="flex flex-col gap-2">
                    <Eyebrow>
                      <span aria-hidden="true" className="size-[7px] tl-pulse rounded-[4px] bg-red" />
                      {t("eyebrow")}
                    </Eyebrow>
                    <h1 className="m-0 font-display text-[30px] leading-[1.08] font-bold tracking-[-0.03em]">
                      {t("title")}
                    </h1>
                    <p className="m-0 text-[13.5px] leading-[1.5] text-muted">{t("text")}</p>
                  </div>
                  <CredentialsStep state={state} onSubmit={onSubmitCredentials} onEdit={onEdit} />
                </>
              ) : (
                <CodeStep state={state} onSubmit={onSubmitCode} onBack={onBack} />
              )}
              <p className="m-0 flex items-center gap-2 border-t border-line2 pt-4 text-[12px] text-faint">
                <Icon name="clipboard" size={12} strokeWidth={2.4} className="shrink-0" />
                {t("recorded")}
              </p>
            </div>
          </div>
        </div>
        {state.step === "credentials" ? (
          <p className="m-0 flex flex-wrap items-center justify-center gap-2 text-[14px] text-muted tl-up2">
            {t("member")}
            <Link
              href={memberSignInHref}
              className={cn(
                "flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[14px] font-bold text-red-text no-underline hover:bg-acc-bg",
                focusRing,
              )}
              data-testid="console-member-link"
            >
              {t("memberLink")}
              <Icon name="arrowRight" size={14} strokeWidth={2.4} className="rtl:-scale-x-100" />
            </Link>
          </p>
        ) : null}
      </main>
    </div>
  );
}
