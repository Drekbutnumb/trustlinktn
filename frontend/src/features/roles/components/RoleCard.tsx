import { useTranslations } from "next-intl";

import { Spotlight } from "@/components/motion";
import { Card, CardEyebrow, CardIcon, CardTitle, Icon } from "@/components/ui";

import type { RoleDefinition } from "../data";
import { ROLE_DEMOS } from "./demos";
import { RoleLink } from "./RoleLink";

export interface RoleCardProps {
  role: RoleDefinition;
}

/**
 * One role card of the drawing (`<a class="tl-card tl-glass">`): eyebrow with the icon badge,
 * the mini demo, the Space Grotesk title, an optional note and the arrow link.
 *
 * The card is a `Card` (glass panel, hover lift, red hairline) rendered as a `Spotlight`
 * article, so the red light follows the cursor and shows on keyboard focus too. The whole
 * card is clickable: the link is stretched over the article with a pseudo-element, while its
 * accessible name stays the short link text ("Vérifier un numéro"), not the whole card.
 */
export function RoleCard({ role }: RoleCardProps) {
  const t = useTranslations("roles");
  const Demo = ROLE_DEMOS[role.id];

  return (
    <Card asChild hover padding="md" className="flex w-full flex-col gap-3.5 rounded-xl">
      <Spotlight as="article" data-role={role.id}>
        <CardEyebrow>
          <CardIcon>
            {/* Drawing: 15px, stroke 2.2, inside the eyebrow badge. */}
            <Icon name={role.icon} size={15} strokeWidth={2.2} />
          </CardIcon>
          {t(`${role.id}.eyebrow`)}
        </CardEyebrow>

        <Demo />

        <CardTitle>{t(`${role.id}.title`)}</CardTitle>

        {role.noteKey ? (
          <p data-slot="role-note" className="m-0 text-[12.5px] leading-[1.45] text-muted">
            {t(role.noteKey)}
          </p>
        ) : null}

        <RoleLink
          href={role.href}
          signedInHref={role.signedInHref}
          className="mt-auto flex items-center gap-2 text-[14.5px] font-bold text-text after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
        >
          {t(`${role.id}.link`)}
          <span
            aria-hidden="true"
            className="tl-arrow group-hover/card:translate-x-1.5 rtl:group-hover/card:-translate-x-1.5"
          >
            →
          </span>
        </RoleLink>
      </Spotlight>
    </Card>
  );
}
