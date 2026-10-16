"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { ROUTES, settingsHref } from "@/lib/routes";

import { InfoPage, InfoSection } from "./parts";

/**
 * "Aide" for everyone (`/help`): the help topics of Paramètres › Aide (`topics`: the page passes
 * `HelpSection` of `@/features/settings`; they answer even when the AI is off), then who to ask: a
 * moderator through a ticket (signed in), a dispute for a problem with an order. Signed in, the
 * footer's "Aide" opens Paramètres › Aide itself (`helpHref()`).
 */
export function HelpScreen({ topics }: { topics: ReactNode }) {
  const t = useTranslations("info.help");
  const signedIn = useAuth().isSignedIn;
  return (
    <InfoPage page="help" title={t("title")} lead={t("lead")}>
      <section
        aria-label={t("topicsAria")}
        className="overflow-hidden rounded-xl border border-line bg-panel"
      >
        {topics}
      </section>
      <InfoSection id="help-ask" kicker={t("askKicker")} title={t("askK")}>
        <p className="m-0 mt-2 text-[14px] leading-[1.55] text-text-soft">
          {signedIn ? t("ask.signedIn") : t("ask.guest")}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          {signedIn ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={settingsHref("tickets")}>
                <Icon name="moderator" size={14} />
                {t("ask.contact")}
              </Link>
            </Button>
          ) : (
            <Button asChild variant="secondary" size="sm">
              <Link href={`${ROUTES.signIn}?next=${encodeURIComponent(ROUTES.help)}`}>
                {t("ask.signIn")}
              </Link>
            </Button>
          )}
        </div>
        <p className="m-0 mt-3 text-[13px] leading-[1.5] text-muted">{t("ask.order")}</p>
      </InfoSection>
    </InfoPage>
  );
}
