"use client";

/**
 * The card's first screen (drawing: "SE CONNECTER" / "Bon retour."): the two method tabs, the
 * "Dernière méthode utilisée" line, then the selected tab's panel (the password form, or
 * builder B's SMS tab).
 */
import { useTranslations } from "next-intl";
import { useId } from "react";

import type { SigninMethod, SigninVia } from "./logic";
import { MethodTabs, panelId, tabId } from "./MethodTabs";
import { PasswordTab } from "./PasswordTab";
import { SmsTab } from "../sms/SmsTab";
import type { OnDemoTarget } from "../sms/types";

export interface MainViewProps {
  method: SigninMethod;
  last: SigninMethod | null;
  onMethod: (method: SigninMethod) => void;
  onSignedIn: (via: SigninVia, restored?: boolean) => void;
  onForgot: () => void;
  onDemoTarget: OnDemoTarget;
}

export function MainView({
  method,
  last,
  onMethod,
  onSignedIn,
  onForgot,
  onDemoTarget,
}: MainViewProps) {
  const t = useTranslations("signin.card");
  const idBase = useId();
  return (
    <div className="flex flex-col gap-[22px]">
      <div className="flex flex-col gap-2">
        <span className="flex items-center gap-2 font-mono text-[11.5px] font-semibold tracking-[.12em] text-red-text uppercase rtl:tracking-normal">
          <span aria-hidden="true" className="size-[7px] tl-pulse rounded-[4px] bg-red" />
          {t("eyebrow")}
        </span>
        <h1 className="m-0 font-display text-[34px] leading-[1.08] font-bold tracking-[-0.03em]">
          {t("title")}
        </h1>
      </div>

      <MethodTabs idBase={idBase} selected={method} last={last} onSelect={onMethod} />
      {last ? (
        <span
          data-slot="last-used"
          className="-mt-3 flex items-center gap-1.5 text-[12px] text-faint"
        >
          <span aria-hidden="true" className="size-1.5 rounded-full bg-green" />
          {t("lastUsed")}
        </span>
      ) : null}

      <div
        key={method}
        role="tabpanel"
        id={panelId(idBase)}
        aria-labelledby={tabId(idBase, method)}
      >
        {method === "password" ? (
          <PasswordTab
            onSignedIn={(restored) => onSignedIn("password", restored)}
            onForgot={onForgot}
            onUseSms={() => onMethod("sms")}
          />
        ) : (
          <SmsTab
            onSignedIn={(restored) => onSignedIn("sms", restored)}
            onDemoTarget={onDemoTarget}
          />
        )}
      </div>
    </div>
  );
}
