import { useTranslations } from "next-intl";

import { Chip } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface DemoTagProps {
  /** The corner of the tile the demo's own content leaves empty. */
  corner?: "bottom-start" | "bottom-end";
  className?: string;
}

/**
 * The "démo" tag (`common.demo`) stamped on every mini demo of the role cards.
 *
 * The tiles show full phone numbers and a private buyer report: illustrations built from the
 * demo seed (fictional personas), never data of the API, which only ever returns masked numbers
 * (docs/frontend-api-map.md, section 2.7). The tag tells the visitor so, the way the console's
 * store gate says "Aperçu flouté d'un rapport de démonstration". It is positioned absolutely, so
 * the drawing's layout of each tile stays untouched; the host is `position: relative`.
 * Inherits the tile's `aria-hidden`: the tag is part of the illustration.
 */
export function DemoTag({ corner = "bottom-start", className }: DemoTagProps) {
  const t = useTranslations("common");

  return (
    <Chip
      variant="neutral"
      data-slot="demo-tag"
      className={cn(
        "absolute bottom-3 rounded-tag py-0.5 font-semibold",
        corner === "bottom-start" ? "start-3" : "end-3",
        className,
      )}
    >
      {t("demo")}
    </Chip>
  );
}
