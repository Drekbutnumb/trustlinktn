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

export function SiteFooter({ className }: SiteFooterProps) {
  const t = useTranslations("footer");
  const tc = useTranslations("common");
  const sep = tc("separator");

  return (
    <HideOnRoutes routes={[ROUTES.signIn]}>
      <footer
        className={cn("mx-auto w-full max-w-[1440px] px-4 md:px-8 lg:px-16", className)}
        style={{ viewTransitionName: FOOTER_TRANSITION_NAME }}
      >
        <div className="flex min-h-[76px] flex-col justify-center gap-2 border-t border-line2 py-4 text-[13.5px] text-muted xl:h-[76px] xl:flex-row xl:items-center xl:justify-between xl:py-0">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <TunisiaFlag width={22} decorative />
            <span>
              {t("madeIn")} {sep} {tc("appName")}
            </span>
            <span aria-hidden="true">{sep}</span>
            <FooterLinks separator={sep} />
          </span>
          <span className="xl:pe-16">
            {FOOTER_PRINCIPLES.map((id) => t(`principles.${id}`)).join(` ${sep} `)}
          </span>
        </div>
      </footer>
    </HideOnRoutes>
  );
}
