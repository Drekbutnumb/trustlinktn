"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

/** "Mes preuves": the link in the header of "Mes commandes". */
export function ProofsLink({ className }: { className?: string }) {
  const t = useTranslations("proofs");
  return (
    <Link
      href={ROUTES.proofs}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-line px-2.5 text-[12.5px] font-bold text-text no-underline hover:bg-panel2",
        className,
      )}
      data-testid="proofs-link"
    >
      <Icon name="bookmark" size={13} strokeWidth={2.2} />
      {t("link")}
    </Link>
  );
}
