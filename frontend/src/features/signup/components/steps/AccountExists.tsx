"use client";

/**
 * The code was right but the number already has an account (`account_exists`, said only once
 * the code is proven): send the visitor to sign in, or let them use another number. The number
 * never goes into the link.
 */
import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { ROUTES } from "@/lib/routes";

import { useSignupFlow } from "../../hooks/useSignupFlow";

export function AccountExists() {
  const t = useTranslations("signup.code.exists");
  const { actions } = useSignupFlow();
  return (
    <div
      role="status"
      data-slot="account-exists"
      className="flex flex-col gap-3.5 rounded-tile border border-line-hi bg-panel2 p-4"
    >
      <span className="flex flex-col gap-1">
        <span className="flex items-center gap-2.5 text-[15px] font-bold">
          <Icon name="user" size={17} strokeWidth={2.2} />
          {t("title")}
        </span>
        <span className="text-[14px] leading-[1.45] text-muted">{t("text")}</span>
      </span>
      <span className="flex flex-wrap gap-2.5">
        <Link
          href={ROUTES.signIn}
          className="relative flex h-12 grow items-center justify-center gap-2 overflow-hidden rounded-md bg-red px-5 font-display text-[16px] font-bold text-on-red tl-cta"
        >
          {t("signIn")}
          <Icon name="arrowRight" size={17} strokeWidth={2.4} className="rtl:-scale-x-100" />
        </Link>
        <button
          type="button"
          onClick={actions.changeNumber}
          className="h-12 rounded-md border border-line-hi bg-transparent px-5 text-[14.5px] font-bold text-text"
        >
          {t("change")}
        </button>
      </span>
    </div>
  );
}
