import { useTranslations } from "next-intl";

import { TunisiaFlag } from "@/components/brand";
import { FOOTER_TRANSITION_NAME } from "@/components/motion";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { FOOTER_PRINCIPLES } from "../data";
import { FooterLinks } from "./FooterLinks";
import { HideOnRoutes } from "./HideOnRoutes";

export interface SiteFooterProps {
  className?: string;
}

/**
 * The footer of the drawing: 76px, top hairline, flag + "Fait en Tunisie · TrustLinkTN" on
 * the start side, then the fact pages (Règles des litiges · Confidentialité · Aide, the app's
 * footer line), the three principles on the end side (stacked on phones). Server-safe (the links
 * are a client part: "Aide" depends on the session).
 */
export function SiteFooter({ className }: SiteFooterProps) {
  const t = useTranslations("footer");
  const tc = useTranslations("common");
  const sep = tc("separator");

  // The sign-in page is one floating card on a full-screen background: no footer.
  return (
    <HideOnRoutes routes={[ROUTES.signIn]}>
      <footer
        className={cn("mx-auto w-full max-w-[1440px] px-4 md:px-8 lg:px-16", className)}
        // Named apart: it fades in with the new page instead of jumping to its new place while the
        // old page is still fading out above it (globals.css "Page transitions").
        style={{ viewTransitionName: FOOTER_TRANSITION_NAME }}
      >
        <div className="flex min-h-[76px] flex-col justify-center gap-2 border-t border-line2 py-4 text-[13.5px] text-muted xl:h-[76px] xl:flex-row xl:items-center xl:justify-between xl:py-0">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <TunisiaFlag width={22} decorative />
            <span>
              {t("madeIn")} {sep} {tc("appName")}
            </span>
            {/* the fact pages (the app's footer line: drawings home, orders, post) */}
            <span aria-hidden="true">{sep}</span>
            <FooterLinks separator={sep} />
          </span>
          {/*
           * Desktop only (the row layout): the fixed assistant bubble (50px, 28px from the end
           * edge) covers the last 78px of the viewport, i.e. 14px inside the footer's 64px
           * gutter and level with this line once the page is scrolled to the bottom. The
           * drawing has the same geometry (its preview never shows both together), so one
           * extra gutter of end padding keeps the text clear of the bubble.
           */}
          <span className="xl:pe-16">
            {FOOTER_PRINCIPLES.map((id) => t(`principles.${id}`)).join(` ${sep} `)}
          </span>
        </div>
      </footer>
    </HideOnRoutes>
  );
}
