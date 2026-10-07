"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import {
  Avatar,
  Button,
  Chip,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
} from "@/components/ui";
import { cn } from "@/lib/utils";

import { listStaffMembers, type StaffMember, type Ticket } from "../api";
import { assignable, STAFF_ROLES } from "../data";
import { LABEL, useErrorText } from "./parts";

type Staff = { list: StaffMember[]; error: null } | { list: null; error: unknown };

/**
 * Hand the ticket to another moderator or admin, picked from the team (GET /admin/staff: the
 * active moderators and admins, never a phone number); not me, not who has it, not who wrote it.
 */
export function AssignDialog({
  ticket,
  meId,
  onOpenChange,
  onConfirm,
}: {
  ticket: Ticket;
  meId: string | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (assigneeId: string, nickname: string | null) => Promise<void>;
}) {
  const t = useTranslations("modTickets.assignDialog");
  const errorText = useErrorText();
  const [staff, setStaff] = useState<Staff | null>(null);
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const c = new AbortController();
    listStaffMembers(c.signal).then(
      (list) => setStaff({ list, error: null }),
      (e: unknown) => {
        if (!c.signal.aborted) setStaff({ list: null, error: e });
      },
    );
    return () => c.abort();
  }, [round]);

  const people = staff?.list
    ? assignable(staff.list, {
        meId,
        assigneeId: ticket.assigned_to?.user_id,
        authorId: ticket.author.user_id,
      })
    : [];
  const nickname = people.find((p) => p.id === picked)?.nickname ?? null;
  const roleWord = (role: string) =>
    (STAFF_ROLES as readonly string[]).includes(role) ? t(`role.${role as "admin"}`) : role;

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
            {staff === null ? (
              <div className="flex flex-col gap-1.5" aria-busy="true" data-testid="assign-loading">
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-11 w-full" />
              </div>
            ) : staff.list === null ? (
              <div className="flex flex-wrap items-center gap-2" data-testid="assign-load-error">
                <p className="m-0 text-[13px] text-red-text" role="alert">
                  {t("loadError")} {errorText(staff.error)}
                </p>
                <Button size="sm" variant="outline" onClick={() => setRound((n) => n + 1)}>
                  {t("retry")}
                </Button>
              </div>
            ) : people.length === 0 ? (
              <p className="m-0 text-[13px] text-muted">{t("noneKnown")}</p>
            ) : (
              people.map((p) => (
                <label
                  key={p.id}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2",
                    picked === p.id ? "border-text bg-panel2" : "border-line hover:border-line-hi",
                  )}
                  data-testid="assign-person"
                >
                  <input
                    type="radio"
                    name="ticket-assignee"
                    checked={picked === p.id}
                    onChange={() => setPicked(p.id)}
                    className="accent-red"
                  />
                  <Avatar size="sm" tone="plain">
                    {p.nickname.slice(0, 1).toUpperCase()}
                  </Avatar>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold">
                    @{p.nickname}
                  </span>
                  <Chip variant="neutral">{roleWord(p.role)}</Chip>
                </label>
              ))
            )}
            <p className="m-0 text-[11.5px] text-faint">{t("knownNote")}</p>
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
            disabled={!picked}
            loading={busy}
            onClick={async () => {
              if (!picked) return;
              setBusy(true);
              setError(null);
              try {
                await onConfirm(picked, nickname);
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
