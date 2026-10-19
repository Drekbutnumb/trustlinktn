"use client";

import { useTranslations } from "next-intl";
import { Fragment } from "react";

import { Link, usePathname } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { ANCHORS, helpHref, inPageHash, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { FACT_LINKS, type FactLink } from "../data";

export interface FactLinksProps {
  withHow?: boolean;
  withCopy?: boolean;
  as?: "p" | "span";
  className?: string;
}

export function FactLinks({ withHow, withCopy, as = "span", className }: FactLinksProps) {
  const t = useTranslations("info.links");
  const signedIn = useAuth().isSignedIn;
  const pathname = usePathname();
  const hrefOf = (id: FactLink): string => (id === "help" ? helpHref(signedIn) : ROUTES[id]);
  const how = { pathname: ROUTES.landing, hash: ANCHORS.verify };
  const howHash = inPageHash(how, pathname);
  const Tag = as;
  const link = "text-inherit underline-offset-2 hover:text-text hover:underline";
  return (
    <Tag className={cn(as === "p" && "m-0", className)} data-testid="fact-links">
      {withHow ? (
        <>
          {howHash ? (
            <a href={howHash} className={link}>
              {t("how")}
            </a>
          ) : (
            <Link href={how} className={link}>
              {t("how")}
            </Link>
          )}
          {" · "}
        </>
      ) : null}
      {FACT_LINKS.map((id, i) => (
        <Fragment key={id}>
          {i > 0 ? " · " : null}
          <Link href={hrefOf(id)} className={link} data-testid={`fact-link-${id}`}>
            {t(id)}
          </Link>
        </Fragment>
      ))}
      {withCopy ? (
        <>
          <br />
          {t("copy")}
        </>
      ) : null}
    </Tag>
  );
}
