"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  Avatar,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "@/components/ui";
import { cn } from "@/lib/utils";

import type { Person, Ticket } from "../api";
import { isUuid } from "../data";
import { LABEL, useErrorText } from "./parts";

/**
 * Hand the ticket to another moderator or admin. The API has no staff list, so the people offered
 * are those the queue already shows (who took or moved a ticket); an account id can be typed too.
 */
export function AssignDialog({
  ticket,
  staff,
  onOpenChange,
  onConfirm,
}: {
  ticket: Ticket;
  staff: readonly Person[];
  onOpenChange: (open: boolean) => void;
  onConfirm: (assigneeId: string, nickname: string | null) => Promise<void>;
}) {
  const t = useTranslations("modTickets.assignDialog");
  const errorText = useErrorText();
  const people = staff.filter((p) => p.user_id !== ticket.assigned_to?.user_id);
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = typed.trim() ? (isUuid(typed) ? typed.trim() : null) : picked;
  const nickname = people.find((p) => p.user_id === target)?.nickname ?? null;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent size="md" closeLabel={t("cancel")}>
        <DialogHeader>
          <DialogTitle>{t("title", { number: ticket.number })}</DialogTitle>
          <DialogDescription>{t("text")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={t("known")}>
            <p className={LABEL}>{t("known")}</p>
            {people.length === 0 ? (
              <p className="m-0 text-[13px] text-muted">{t("noneKnown")}</p>
            ) : (
              people.map((p) => (
                <label
                  key={p.user_id}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2",
                    picked === p.user_id && !typed.trim()
                      ? "border-text bg-panel2"
                      : "border-line hover:border-line-hi",
                  )}
                  data-testid="assign-person"
                >
                  <input
                    type="radio"
                    name="ticket-assignee"
                    checked={picked === p.user_id && !typed.trim()}
                    onChange={() => {
                      setPicked(p.user_id);
                      setTyped("");
                    }}
                    className="accent-red"
                  />
                  <Avatar size="sm" tone="plain">
                    {p.nickname.slice(0, 1).toUpperCase()}
                  </Avatar>
                  <span className="flex-1 text-[13.5px] font-bold">@{p.nickname}</span>
                </label>
              ))
            )}
            <p className="m-0 text-[11.5px] text-faint">{t("knownNote")}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="assign-id" className={LABEL}>
              {t("byId")}
            </label>
            <Input
              id="assign-id"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={t("byIdPh")}
              invalid={!!typed.trim() && !isUuid(typed)}
              className="font-mono"
              data-testid="assign-id"
            />
          </div>
          {error ? (
            <p className="m-0 text-[13px] text-red-text" role="alert">
              {error}
            </p>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} data-testid="assign-cancel">
            {t("cancel")}
          </Button>
          <Button
            disabled={!target}
            loading={busy}
            onClick={async () => {
              if (!target) return;
              setBusy(true);
              setError(null);
              try {
                await onConfirm(target, nickname);
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
            data-testid="assign-confirm"
          >
            {t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
