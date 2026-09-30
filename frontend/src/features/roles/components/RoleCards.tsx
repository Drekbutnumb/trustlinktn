import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { Reveal, REVEAL_STEP } from "@/components/motion";
import { cn } from "@/lib/utils";

import { ROLES } from "../data";
import { RoleCard } from "./RoleCard";

export type RoleCardsProps = ComponentProps<"section">;

/**
 * The three role cards (Acheteurs, Boutiques, Livraison) of the landing page: the last
 * section of the drawing, before the footer.
 *
 * Desktop: the drawing's grid (3 columns, 20px gap, 64px side margins, top hairline, 56px above
 * and 44px below). Phone (the mobile drawing stops at the hero): one column with the 16px gutter.
 * Each card reveals on scroll, staggered by 0.12 s like the drawing's `tl-up` steps.
 * Pass `className` to change the margins when the page provides its own gutters.
 */
export function RoleCards({ className, ...props }: RoleCardsProps) {
  const t = useTranslations("roles");

  return (
    <section
      aria-label={t("sectionLabel")}
      data-slot="role-cards"
      className={cn(
        "mx-4 grid grid-cols-1 gap-5 border-t border-line2 pt-10 pb-11 md:mx-8 md:mt-7 md:pt-14 lg:mx-16 lg:grid-cols-3",
        className,
      )}
      {...props}
    >
      {ROLES.map((role, index) => (
        <Reveal key={role.id} delay={REVEAL_STEP * index} className="flex">
          <RoleCard role={role} />
        </Reveal>
      ))}
    </section>
  );
}
