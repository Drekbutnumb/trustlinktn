import { useTranslations } from "next-intl";

import { Chip } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface DemoTagProps {
  corner?: "bottom-start" | "bottom-end";
  className?: string;
}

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
