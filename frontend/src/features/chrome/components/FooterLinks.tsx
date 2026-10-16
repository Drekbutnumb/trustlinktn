"use client";

import { useTranslations } from "next-intl";
import { Fragment } from "react";

import { Link } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { helpHref, ROUTES } from "@/lib/routes";

import { FOOTER_LINKS } from "../data";

/**
 * "Règles des litiges · Confidentialité · Aide" in the site footer (public pages): "Aide" opens
 * Paramètres › Aide when signed in, the public help page otherwise.
 */
export function FooterLinks({ separator }: { separator: string }) {
  const t = useTranslations("footer.links");
  const signedIn = useAuth().isSignedIn;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5" data-testid="footer-links">
      {FOOTER_LINKS.map((id, i) => (
        <Fragment key={id}>
          {i > 0 ? <span aria-hidden="true">{separator}</span> : null}
          <Link
            href={id === "help" ? helpHref(signedIn) : ROUTES[id]}
            className="text-muted underline-offset-2 hover:text-text hover:underline"
          >
            {t(id)}
          </Link>
        </Fragment>
      ))}
    </span>
  );
}
