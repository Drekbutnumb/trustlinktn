"use client";

import { useTranslations } from "next-intl";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

export interface SecureAccessCardProps {
  emailCodeOn: boolean;
  firstSignIn: boolean;
  onSetUp: string;
  className?: string;
}

export function SecureAccessCard({
  emailCodeOn,
  firstSignIn,
  onSetUp,
  className,
}: SecureAccessCardProps) {
  const t = useTranslations("staffConsole.secure");
  if (emailCodeOn) return null;
  return (
    <section
      aria-labelledby="secure-access-title"
      className={cn(
        "relative flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-line bg-panel px-5 py-4 tl-up",
        className,
      )}
      data-testid="secure-access"
      data-first={firstSignIn || undefined}
    >
      <span aria-hidden="true" className="tl-gb" />
      <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-acc-bg text-red-text">
        <Icon name="shieldPlain" size={20} strokeWidth={2.2} />
      </span>
      <div className="min-w-0 flex-1 basis-[300px]">
        <h2
          id="secure-access-title"
          className="m-0 font-display text-[18px] leading-tight font-bold tracking-[-0.01em]"
        >
          {t("title")}
        </h2>
        <p className="m-0 mt-1 text-[13.5px] leading-snug text-muted">
          {firstSignIn ? t("first") : t("text")}
        </p>
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <Button asChild>
          <Link href={onSetUp} data-testid="secure-access-cta">
            {t("cta")}
          </Link>
        </Button>
        <span className="text-[11.5px] text-faint">{t("note")}</span>
      </div>
    </section>
  );
}
