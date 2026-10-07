"use client";

import { useTranslations } from "next-intl";

import { Radar } from "@/components/brand";
import { Button, Kbd } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { TicketRow } from "../api";
import { keyLabel, SHORTCUTS } from "../data";

/**
 * No case open: what the keys do, and the oldest waiting ticket to open in one click. Nothing is
 * opened by itself: opening a ticket is written to the audit log (and, for a message, reads a
 * conversation), so the moderator chooses.
 */
export function PickCase({
  first,
  loading,
  onOpen,
  className,
}: {
  first: TicketRow | null;
  loading: boolean;
  onOpen: (id: string) => void;
  className?: string;
}) {
  const t = useTranslations("modTickets");
  return (
    <div
      className={cn("grid place-items-center p-8 @min-[960px]:col-span-2", className)}
      data-testid="ticket-pick"
    >
      <div className="flex max-w-[420px] flex-col items-center gap-4 text-center">
        <Radar size={88} />
        <div>
          <p className="m-0 font-display text-[19px] font-bold">{t("pick.title")}</p>
          <p className="m-0 mt-1.5 text-[13.5px] leading-normal text-muted">{t("pick.text")}</p>
        </div>
        {first ? (
          <Button
            variant="secondary"
            onClick={() => onOpen(first.id)}
            data-testid="ticket-open-oldest"
          >
            {t("pick.oldest", { number: first.number })}
          </Button>
        ) : loading ? null : (
          <p className="m-0 text-[13px] text-faint">{t("pick.none")}</p>
        )}
        <ul
          className="m-0 flex list-none flex-wrap justify-center gap-x-4 gap-y-2 p-0"
          aria-label={t("keysAria")}
        >
          {SHORTCUTS.map((s) => (
            <li key={s.id} className="flex items-center gap-1.5 text-[12px] text-muted">
              <Kbd>{keyLabel(s.id)}</Kbd>
              {t(`keys.${s.id}`)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
