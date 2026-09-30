import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

/**
 * The green-dot line above the map: the "Propriétaire vérifié" badge is a
 * separate fact, never a "trusted" label.
 */
export function OwnerBadgeLine({ className }: { className?: string }) {
  const t = useTranslations("levels");

  return (
    <span
      data-slot="owner-badge"
      className={cn(
        "flex items-center gap-2 text-[13px] font-semibold text-muted md:whitespace-nowrap",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full bg-green shadow-green-dot"
      />
      {t("badge")}
    </span>
  );
}
