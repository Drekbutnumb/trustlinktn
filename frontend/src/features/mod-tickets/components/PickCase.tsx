"use client";

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

import type { TicketRow } from "../api";
import { keyLabel, SHORTCUTS } from "../data";
import { EmptyCase } from "./parts";

/**
 * No case open (the detail card): one sentence, the oldest waiting ticket to open in one click,
 * the keys of the list. Nothing is opened by itself: opening a ticket is written to the audit log
 * (and, for a message, reads a conversation), so the moderator chooses.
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
    <EmptyCase
      className={cn(
        "h-full rounded-xl border border-line bg-panel max-lg:min-h-[420px]",
        className,
      )}
      icon="flag"
      title={t("pick.title")}
      text={t("pick.text")}
      action={
        first
          ? {
              label: t("pick.oldest", { number: first.number }),
              onClick: () => onOpen(first.id),
              testId: "ticket-open-oldest",
            }
          : null
      }
      keys={SHORTCUTS.filter((s) => s.scope === "list").map((s) => ({
        keys: [keyLabel(s.id)],
        label: t(`keys.${s.id}`),
      }))}
      keysLabel={t("keysAria")}
      testId="ticket-pick"
    >
      {!first && !loading ? <p className="m-0 text-[13px] text-faint">{t("pick.none")}</p> : null}
    </EmptyCase>
  );
}
