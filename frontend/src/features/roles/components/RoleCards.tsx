import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { Reveal, REVEAL_STEP } from "@/components/motion";
import { cn } from "@/lib/utils";

import { ROLES } from "../data";
import { RoleCard } from "./RoleCard";

export type RoleCardsProps = ComponentProps<"section">;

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
