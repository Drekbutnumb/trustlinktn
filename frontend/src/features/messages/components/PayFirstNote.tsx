"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * Under a store's message that asks to be paid before delivery, for the buyer: a warning, never a
 * block (the server flags the message `pay_first`; the buyer decides).
 */
export function PayFirstNote({ className }: { className?: string }) {
  const t = useTranslations("messages");
  return (
    <div
      role="note"
      className={cn(
        "mt-[3px] flex gap-2.5 rounded-strip border-[1.5px] border-dashed border-warn-text bg-bg px-[13px] py-[11px] text-[13px] leading-normal",
        className,
      )}
      data-testid="pay-first-warning"
    >
      <Icon name="shield" size={16} className="mt-0.5 shrink-0 text-warn-text" />
      <span>
        <strong>{t("warn.title")}</strong>
        <br />
        <span className="text-muted">{t("warn.text")}</span>
      </span>
    </div>
  );
}
