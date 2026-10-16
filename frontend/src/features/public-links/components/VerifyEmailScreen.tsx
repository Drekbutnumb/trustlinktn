"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Seal } from "@/components/brand";
import { Button } from "@/components/ui";
import { Link } from "@/i18n";
import { isApiError, useMe } from "@/lib/api";
import { signInHref } from "@/lib/auth/guard";
import { ROUTES, settingsHref } from "@/lib/routes";

import { resendEmailLink, verifyEmailLink } from "../api";
import { RESEND_ERRORS } from "../data";
import { useOnce } from "../hooks/useOnce";
import { emailFailure, errorWord } from "../rules";
import { LinkShell, Loading, Notice } from "./parts";

type Resend = "idle" | "busy" | "sent" | (typeof RESEND_ERRORS)[number] | "failed";

/**
 * `/verify-email?token=` (api map 4.0): the confirmation e-mail's link. The token is posted once
 * (`POST /auth/email/verify`, no sign-in); opening the link again after it worked answers success
 * too. A used, expired or replaced link offers a new one (signed in) or the sign-in. When the
 * confirmation verified the account's store born here, the page says so and leads to "Mise en
 * route".
 */
export function VerifyEmailScreen() {
  const t = useTranslations("publicLinks.email");
  const token = useSearchParams().get("token")?.trim() || null;
  const result = useOnce(token, verifyEmailLink);
  const { isSignedIn, reload } = useMe();

  // A store verified by this link: the frame's menus read `/me.verified_store`.
  const reloaded = useRef(false);
  const verifiedStore = result.status === "done" && result.data.native_store_verified;
  useEffect(() => {
    if (!verifiedStore || !isSignedIn || reloaded.current) return;
    reloaded.current = true;
    void reload().catch(() => undefined);
  }, [verifiedStore, isSignedIn, reload]);

  if (token === null)
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="mail" title={t("missingTitle")} testId="verify-email">
        <p className="m-0 text-[15px] text-muted">{t("missingText")}</p>
        <NewLink />
      </LinkShell>
    );

  if (result.status === "loading")
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="mail" title={t("checking")} testId="verify-email">
        <Loading />
      </LinkShell>
    );

  if (result.status === "failed") {
    const failure = emailFailure(result.error);
    if (failure === "invalid")
      return (
        <LinkShell
          eyebrow={t("eyebrow")}
          icon="mail"
          title={t("invalidTitle")}
          testId="verify-email"
        >
          <p className="m-0 text-[15px] text-muted" data-testid="email-invalid">
            {t("invalidText")}
          </p>
          <NewLink />
        </LinkShell>
      );
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="mail" title={t("failedTitle")} testId="verify-email">
        <FailedLine failure={failure} onRetry={result.reload} />
      </LinkShell>
    );
  }

  return (
    <LinkShell eyebrow={t("eyebrow")} icon="mail" title={t("doneTitle")} testId="verify-email">
      <Notice tone="ok" testId="email-confirmed">
        {t("doneText")}
      </Notice>
      {result.data.native_store_verified ? (
        <section
          className="flex flex-wrap items-center gap-5 rounded-xl border border-ok-line bg-panel px-5 py-5"
          data-testid="email-store-verified"
        >
          <Seal size={92} text={t("seal")} className="shrink-0 text-green" />
          <div className="min-w-0 flex-1">
            <h2 className="m-0 font-display text-[19px] leading-[1.25] font-bold">
              {t("storeTitle")}
            </h2>
            <p className="mt-1.5 mb-3.5 text-[14px] leading-[1.55] text-muted">{t("storeText")}</p>
            <Button asChild>
              <Link href={isSignedIn ? ROUTES.setup : signInHref(ROUTES.setup)}>
                {t("toSetup")}
              </Link>
            </Button>
          </div>
        </section>
      ) : (
        <div>
          <Button asChild variant="outline">
            <Link href={isSignedIn ? ROUTES.home : ROUTES.signIn}>
              {isSignedIn ? t("toHome") : t("toSignIn")}
            </Link>
          </Button>
        </div>
      )}
    </LinkShell>
  );
}

function FailedLine({
  failure,
  onRetry,
}: {
  failure: "network_error" | "failed";
  onRetry: () => void;
}) {
  const common = useTranslations("publicLinks.common");
  return (
    <div className="flex flex-col items-start gap-4" data-testid="email-failed">
      <Notice tone="bad">{common(failure)}</Notice>
      <Button variant="outline" onClick={onRetry}>
        {common("retry")}
      </Button>
    </div>
  );
}

/** "Envoyer un nouveau lien" (signed in), else the sign-in that comes back here. */
function NewLink() {
  const t = useTranslations("publicLinks.email");
  const { isSignedIn } = useMe();
  const [state, setState] = useState<Resend>("idle");

  if (!isSignedIn)
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="m-0 text-[14px] text-text-soft">{t("signInToResend")}</p>
        <Button asChild variant="outline">
          <Link href={signInHref(ROUTES.verifyEmail)} data-testid="email-sign-in">
            {t("toSignIn")}
          </Link>
        </Button>
      </div>
    );

  return (
    <div className="flex flex-col items-start gap-3">
      {state === "sent" ? (
        <Notice tone="ok" testId="email-sent">
          {t("sent")}
        </Notice>
      ) : state === "idle" || state === "busy" ? null : (
        <Notice
          tone={state === "email_already_verified" ? "ok" : "bad"}
          testId="email-resend-error"
        >
          {t(`resendErrors.${state}`)}
        </Notice>
      )}
      {state === "no_email" ? (
        <Button asChild variant="outline">
          <Link href={settingsHref("account")}>{t("toSettings")}</Link>
        </Button>
      ) : state === "email_already_verified" ? null : (
        <Button
          variant={state === "sent" ? "outline" : "primary"}
          loading={state === "busy"}
          disabled={state === "busy"}
          onClick={async () => {
            setState("busy");
            try {
              await resendEmailLink();
              setState("sent");
            } catch (e) {
              setState(isApiError(e) ? errorWord(e, RESEND_ERRORS) : "failed");
            }
          }}
          data-testid="email-resend"
        >
          {t("resend")}
        </Button>
      )}
    </div>
  );
}
