"use client";

/**
 * "PEUT ATTENDRE" (drawing `laters`): what the store can do after opening, as small links. A
 * store born here sees "Ajouter une page ailleurs" where a store with a page sees "Autres
 * comptes" (same place in the settings).
 */
import { useTranslations } from "next-intl";
import { useId } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { LATER_LINKS } from "./data";
import { kickerClass, toolClass } from "./parts";

export function LaterLinks({ native }: { native: boolean }) {
  const t = useTranslations("setup.steps.later");
  const kickerId = useId();
  return (
    <nav
      aria-labelledby={kickerId}
      data-slot="later"
      className="border-t border-line2 bg-input px-[22px] pt-[14px] pb-4"
    >
      <div id={kickerId} className={cn(kickerClass, "mb-2")}>
        {t("kicker")}
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {LATER_LINKS.map((link) => {
          const id = native && link.hereId ? link.hereId : link.id;
          return (
            <li key={link.id}>
              <Link href={link.href} data-later={id} className={cn(toolClass, "h-8")}>
                <Icon name={link.icon} size={12} strokeWidth={2.1} />
                {t(id)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
