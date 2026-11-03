"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { Led } from "@/components/brand";
import { Button, Icon, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { RowAction, StaffAccount, StaffRole, StaffStatus } from "../data";
import { type Guard, type RowGuards, rowErrorKey } from "../logic";
import { PasswordField } from "./PasswordField";

export interface RowCallbacks {
  onSetRole: (id: string, role: StaffRole) => void;
  onSetStatus: (id: string, status: StaffStatus) => void;
  onCodeOff: (id: string) => void;
  onSetPassword: (id: string, password: string) => void;
}

const ACTION_BTN =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-transparent px-2.5 text-[12px] font-bold text-text hover:border-line-hi hover:bg-panel2 disabled:cursor-not-allowed disabled:opacity-45";

const CONFIRMED = ["suspend", "codeOff", "toModerator"] as const;
type Confirmed = (typeof CONFIRMED)[number];

function needsConfirm(action: RowAction): action is Confirmed {
  return (CONFIRMED as readonly string[]).includes(action);
}

export function AccountRow({
  account,
  self,
  guards,
  busy,
  error,
  callbacks,
}: {
  account: StaffAccount;
  self: boolean;
  guards: RowGuards;
  busy: boolean;
  error: string | null;
  callbacks: RowCallbacks;
}) {
  const t = useTranslations("modStaff");
  const format = useFormatter();
  const [panel, setPanel] = useState<"password" | "confirm" | null>(null);
  const [pending, setPending] = useState<Confirmed | null>(null);
  const admin = account.role === "admin";
  const active = account.status === "active";
  const reason = (g: Guard) => (g.ok ? undefined : t(`guards.${g.reason}`));

  const run = (action: RowAction) => {
    if (action === "toAdmin") callbacks.onSetRole(account.id, "admin");
    else if (action === "toModerator") callbacks.onSetRole(account.id, "moderator");
    else if (action === "suspend") callbacks.onSetStatus(account.id, "suspended");
    else if (action === "reactivate") callbacks.onSetStatus(account.id, "active");
    else if (action === "codeOff") callbacks.onCodeOff(account.id);
    setPanel(null);
    setPending(null);
  };
  const ask = (action: RowAction) => {
    if (needsConfirm(action)) {
      setPending(action);
      setPanel("confirm");
    } else run(action);
  };

  return (
    <li
      className={cn(
        "flex flex-col gap-3 border-b border-line2 px-4 py-3.5 last:border-b-0",
        !active && "opacity-75",
      )}
      data-testid={`staff-row-${account.id}`}
      data-role={account.role}
      data-status={account.status}
      aria-busy={busy || undefined}
    >
      <div className="grid grid-cols-[minmax(0,1.6fr)_130px_90px_150px_minmax(0,1fr)] items-center gap-3 max-[980px]:grid-cols-[minmax(0,1fr)_auto] max-[980px]:gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-full font-display text-[15px] font-bold",
              admin
                ? "bg-[linear-gradient(135deg,var(--red),color-mix(in_srgb,var(--red)_53%,black))] text-on-red"
                : "bg-(image:--avatar-bg) text-(--avatar-text) shadow-[inset_0_0_0_1.5px_var(--line-hi)]",
            )}
          >
            {account.display_name.trim().charAt(0).toLocaleUpperCase("fr")}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="flex items-center gap-2 truncate text-[14px] font-bold">
              <bdi>{account.display_name}</bdi>
              {self ? (
                <span className="rounded-xs bg-panel2 px-1.5 py-0.5 font-mono text-[10px] text-muted">
                  {t("you")}
                </span>
              ) : null}
            </span>
            <span dir="ltr" className="truncate text-start text-[12px] text-muted rtl:text-end">
              {account.nickname ? (
                <>
                  <Mono className="text-[12px]">@{account.nickname}</Mono> ·{" "}
                </>
              ) : null}
              <Mono className="text-[12px]">{account.email}</Mono>
            </span>
          </span>
        </div>
        <span
          className={cn(
            "inline-flex h-6 w-fit items-center rounded-full border px-2.5 font-mono text-[10.5px] font-bold tracking-[0.08em] uppercase rtl:tracking-normal",
            admin ? "border-acc-line bg-acc-bg text-red-text" : "border-line-hi text-muted",
          )}
          data-testid="staff-role"
        >
          {t(`role.${admin ? "admin" : "moderator"}`)}
        </span>
        <span className="flex items-center gap-1.5 text-[12.5px] font-semibold" data-testid="staff-status">
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", active ? "bg-green" : "bg-line-hi")} />
          {t(`status.${active ? "active" : "suspended"}`)}
        </span>
        <span className="flex items-center gap-1.5 text-[12.5px] text-muted" data-testid="staff-code">
          <Led on={account.email_code_on} size={6} />
          {t(`code.${account.email_code_on ? "on" : "off"}`)}
        </span>
        <span className="truncate text-[12px] text-muted max-[980px]:col-span-2">
          {t("columns.created")} {format.dateTime(new Date(account.created_at), { dateStyle: "medium" })}
          {" · "}
          {t("columns.lastActive")}{" "}
          {account.last_active_at
            ? format.relativeTime(new Date(account.last_active_at), new Date())
            : t("never")}
        </span>
        <div className="col-span-full flex flex-wrap justify-start gap-1.5">
          <button
            type="button"
            className={ACTION_BTN}
            disabled={busy || !guards.changeRole.ok}
            title={reason(guards.changeRole)}
            onClick={() => ask(admin ? "toModerator" : "toAdmin")}
            data-testid="staff-action-role"
          >
            <Icon name={admin ? "user" : "shieldCheck"} size={13} />
            {t(`actions.${admin ? "toModerator" : "toAdmin"}`)}
          </button>
          <button
            type="button"
            className={cn(ACTION_BTN, active && "text-red-text")}
            disabled={busy || !guards.suspend.ok}
            title={reason(guards.suspend)}
            onClick={() => ask(active ? "suspend" : "reactivate")}
            data-testid="staff-action-status"
          >
            <Icon name={active ? "padlock" : "refresh"} size={13} />
            {t(`actions.${active ? "suspend" : "reactivate"}`)}
          </button>
          <button
            type="button"
            className={ACTION_BTN}
            disabled={busy || !guards.codeOff.ok}
            title={reason(guards.codeOff)}
            onClick={() => ask("codeOff")}
            data-testid="staff-action-code"
          >
            <Icon name="mail" size={13} />
            {t("actions.codeOff")}
          </button>
          <button
            type="button"
            className={ACTION_BTN}
            disabled={busy}
            aria-expanded={panel === "password"}
            onClick={() => setPanel(panel === "password" ? null : "password")}
            data-testid="staff-action-password"
          >
            <Icon name="wrench" size={13} />
            {t("actions.password")}
          </button>
        </div>
      </div>
      {panel === "confirm" && pending ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line2 bg-input px-4 py-3 tl-up" data-testid="staff-confirm">
          <Icon name="alert" size={14} className="text-warn-text" />
          <span className="text-[13px]">{t(`confirm.${pending}`, { name: account.display_name })}</span>
          <span className="flex-1" />
          <Button size="sm" variant={pending === "suspend" ? "primary" : "secondary"} onClick={() => run(pending)} data-testid="staff-confirm-yes">
            {t(`actions.${pending}`)}
          </Button>
          <Button size="sm" variant="subtle" onClick={() => setPanel(null)}>
            {t("cancel")}
          </Button>
        </div>
      ) : null}
      {panel === "password" ? (
        <NewPassword
          busy={busy}
          onSubmit={(p) => {
            callbacks.onSetPassword(account.id, p);
            setPanel(null);
          }}
          onCancel={() => setPanel(null)}
        />
      ) : null}
      {error ? (
        <p role="alert" data-code={error} className="m-0 flex items-center gap-2 text-[12.5px] font-bold text-red-text" data-testid="staff-row-error">
          <Icon name="alert" size={13} />
          {t(`errors.${rowErrorKey(error)}`)}
        </p>
      ) : null}
    </li>
  );
}

function NewPassword({
  busy,
  onSubmit,
  onCancel,
}: {
  busy: boolean;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("modStaff.passwordDialog");
  const id = useId();
  const [value, setValue] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (value.length >= 8 && !busy) onSubmit(value);
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-lg border border-line2 bg-input px-4 py-3 tl-up" data-testid="staff-password-form">
      <label htmlFor={id} className="text-[13px] font-bold">
        {t("title")}
      </label>
      <p className="m-0 text-[12px] text-muted">{t("text")}</p>
      <div className="max-w-[520px]">
        <PasswordField id={id} value={value} onChange={setValue} disabled={busy} testId="staff-password-input" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={value.length < 8} loading={busy} data-testid="staff-password-submit">
          {t("submit")}
        </Button>
        <Button size="sm" variant="subtle" onClick={onCancel}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
