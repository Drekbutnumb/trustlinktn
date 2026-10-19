"use client";

import { useTranslations } from "next-intl";
import type { HTMLAttributes } from "react";

import { Link } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth";
import { inPageHash, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { WHY_HREF } from "../data";
import styles from "../hero.module.css";

const WHY_CLASS = "underline underline-offset-[3px]";

export interface SignUpLineProps extends HTMLAttributes<HTMLDivElement> {
  signUpHref?: string;
  whyHref?: string;
}

export function SignUpLine({
  signUpHref = ROUTES.signUp,
  whyHref = WHY_HREF,
  className,
  ...rest
}: SignUpLineProps) {
  const t = useTranslations("hero");
  const { isSignedIn } = useAuth();
  const whyHash = inPageHash(whyHref);
  return (
    <div
      data-slot="sign-up-line"
      className={cn(
        "mt-0.5 hidden max-w-[680px] flex-col gap-1 text-[13px] leading-normal text-muted md:flex",
        className,
      )}
      {...rest}
    >
      {isSignedIn ? null : (
        <span>
          {t("account.text")}{" "}
          <Link href={signUpHref} className={styles.marker}>
            {t("account.cta")}
          </Link>
        </span>
      )}
      <span className="text-faint">
        {t("newPlatform.text")}{" "}
        {whyHash ? (
          <a href={whyHash} className={WHY_CLASS}>
            {t("newPlatform.why")}
          </a>
        ) : (
          <Link href={whyHref} className={WHY_CLASS}>
            {t("newPlatform.why")}
          </Link>
        )}
      </span>
    </div>
  );
}
