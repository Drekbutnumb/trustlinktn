"use client";

/**
 * The buyer's ending (drawing: "Compte créé"): what the account can do, the optional e-mail
 * confirmation (masked address, "Renvoyer"), then back to where the visitor came from
 * (`?next=`, else the scanner) or "Mon espace".
 */
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense, type ReactNode } from "react";

import { Icon, Mono, Spinner } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { safeNextPath } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { useErrorText } from "./errors";
import { useEmailResend } from "./useEmailResend";

/** `amira@exemple.tn` -> `a•••@exemple.tn` (drawing emailMasked). */
export function maskEmail(email: string): string {
  const value = email.trim();
  const at = value.indexOf("@");
  return at > 1 ? `${value[0]}•••${value.slice(at)}` : value;
}

const CTA_CLASS =
  "tl-cta relative flex h-[58px] grow items-center justify-center overflow-hidden rounded-md bg-red px-5 font-display text-[18px] font-bold text-on-red";

export interface BuyerEndingProps {
  email: string;
  emailSent: boolean;
}

export function BuyerEnding({ email, emailSent }: BuyerEndingProps) {
  const t = useTranslations("signup.done.buyer");
  return (
    <div data-slot="buyer-ending" className="flex flex-col gap-5">
      <p className="m-0 text-[16px] leading-[1.5] text-muted">{t("text")}</p>
      {email.trim() ? <EmailBox email={email} emailSent={emailSent} /> : null}
      <div className="flex gap-3">
        <Suspense fallback={<ContinueLink href={ROUTES.home} label={t("continue.home")} />}>
          <ContinueFromQuery />
        </Suspense>
        <Link
          href={ROUTES.account}
          className="flex h-[58px] shrink-0 items-center rounded-md border border-line-hi px-[22px] text-[16px] font-bold"
        >
          {t("account")}
        </Link>
      </div>
    </div>
  );
}

function EmailBox({ email, emailSent }: BuyerEndingProps) {
  const t = useTranslations("signup.done.buyer.email");
  const errorText = useErrorText();
  const { status, error, resend } = useEmailResend();
  const masked = maskEmail(email);
  // A new link was just sent (or is on its way): no second one from this screen.
  const busy = status === "sending" || status === "sent";
  const mono = (chunks: ReactNode) => <Mono className="text-text">{chunks}</Mono>;

  let line: ReactNode;
  if (status === "failed" && error) {
    line = (
      <span role="alert" className="font-semibold text-red-text">
        {errorText(error)}
      </span>
    );
  } else if (status === "sent") {
    line = t.rich("resent", { email: masked, mono });
  } else if (emailSent) {
    line = t.rich("sent", { email: masked, mono });
  } else {
    line = t.rich("notSent", { email: masked, mono });
  }

  return (
    <div
      data-slot="email-box"
      className="flex items-center justify-between gap-3.5 rounded-tile bg-panel2 px-4 py-3.5"
    >
      <span className="flex min-w-0 items-center gap-3">
        <Icon name="mail" size={18} strokeWidth={2.2} className="shrink-0" />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[14.5px] font-bold">{t("title")}</span>
          <span aria-live="polite" className="text-[13.5px] text-muted">
            {line}
          </span>
        </span>
      </span>
      <button
        type="button"
        onClick={() => {
          if (!busy) void resend();
        }}
        aria-disabled={busy ? true : undefined}
        className={cn(
          "flex h-[38px] shrink-0 items-center gap-2 rounded-pill border border-line-hi bg-transparent px-3.5 font-sans text-[13.5px] font-bold text-text",
          status === "sent" && "opacity-50",
        )}
      >
        {status === "sending" ? <Spinner size={14} /> : null}
        {t("resend")}
      </button>
    </div>
  );
}

/** Where "continue" goes: the `?next=` path the visitor came from, else the scanner. */
function ContinueFromQuery() {
  const t = useTranslations("signup.done.buyer.continue");
  const next = useSearchParams()?.get("next") ?? null;
  const href = safeNextPath(next);
  const path = href.split(/[?#]/)[0];
  const label =
    href === ROUTES.home ? t("home") : path === ROUTES.checkNumber ? t("checkNumber") : t("next");
  return <ContinueLink href={href} label={label} />;
}

function ContinueLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} data-slot="continue" className={CTA_CLASS}>
      <span aria-hidden="true" className="tl-shine" />
      {label}
    </Link>
  );
}
