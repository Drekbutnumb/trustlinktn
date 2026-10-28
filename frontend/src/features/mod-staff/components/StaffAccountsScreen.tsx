"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon, Skeleton } from "@/components/ui";
import { ModerationFrame } from "@/features/staff-console";
import { cn } from "@/lib/utils";

import {
  ROLE_FILTERS,
  STATUS_FILTERS,
  type RoleFilter,
  type StaffAccount,
  type StaffCreateForm,
  type StaffRole,
  type StaffStatus,
  type StatusFilter,
} from "../data";
import { filterAccounts, rowErrorKey, rowGuards, sortAccounts } from "../logic";
import { AccountRow, type RowCallbacks } from "./AccountRow";
import { CreateForm, type CreateState } from "./CreateForm";

export interface StaffAccountsScreenProps {
  meId: string | null;
  accounts: StaffAccount[] | null;
  loadError: string | null;
  onRetry: () => void;
  create: CreateState & { open: boolean };
  onOpenCreate: () => void;
  onCloseCreate: () => void;
  onCreate: (form: StaffCreateForm) => void;
  rows: { busyId: string | null; error: { id: string; code: string } | null };
  onSetRole: (id: string, role: StaffRole) => void;
  onSetStatus: (id: string, status: StaffStatus) => void;
  onCodeOff: (id: string) => void;
  onSetPassword: (id: string, password: string) => void;
}

const SEG =
  "inline-flex h-[30px] items-center rounded-md border-0 px-3 text-[12.5px] font-bold whitespace-nowrap";

export function StaffAccountsScreen(props: StaffAccountsScreenProps) {
  const t = useTranslations("modStaff");
  const [role, setRole] = useState<RoleFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [q, setQ] = useState("");
  const all = props.accounts ? sortAccounts(props.accounts) : null;
  const shown = all ? filterAccounts(all, { role, status, q }) : null;
  const callbacks: RowCallbacks = {
    onSetRole: props.onSetRole,
    onSetStatus: props.onSetStatus,
    onCodeOff: props.onCodeOff,
    onSetPassword: props.onSetPassword,
  };

  return (
    <ModerationFrame
      section="staff"
      refresh={{ onRefresh: props.onRetry, testId: "staff-refresh" }}
      filter={
        <div className="flex flex-wrap items-center gap-2">
          <Segments
            aria={t("filters.roleAria")}
            options={ROLE_FILTERS}
            value={role}
            onChange={setRole}
            label={(v) => t(`filters.role.${v}`)}
            testId="staff-filter-role"
          />
          <Segments
            aria={t("filters.statusAria")}
            options={STATUS_FILTERS}
            value={status}
            onChange={setStatus}
            label={(v) => t(`filters.status.${v}`)}
            testId="staff-filter-status"
          />
        </div>
      }
      actions={
        <Button onClick={props.onOpenCreate} disabled={props.create.open} data-testid="staff-new">
          <Icon name="plus" size={14} strokeWidth={2.6} />
          {t("new")}
        </Button>
      }
    >
      <div className="flex flex-col gap-5" data-testid="staff-accounts">
        {props.create.open ? (
          <CreateForm state={props.create} onSubmit={props.onCreate} onClose={props.onCloseCreate} />
        ) : null}
        {props.loadError ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-panel p-5">
            <p role="alert" className="m-0 flex items-center gap-2 text-[13px] font-bold text-red-text" data-testid="staff-load-error">
              <Icon name="alert" size={14} />
              {t("loadFailed")} {t(`errors.${rowErrorKey(props.loadError)}`)}
            </p>
            <Button variant="outline" size="sm" onClick={props.onRetry}>
              {t("retry")}
            </Button>
          </div>
        ) : null}
        {!all && !props.loadError ? (
          <div className="flex flex-col gap-2" aria-busy="true" data-testid="staff-loading">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : null}
        {all && shown ? (
          <section
            aria-label={t("title")}
            className="overflow-clip rounded-xl border border-line bg-panel"
            data-testid="staff-list"
          >
            <div className="flex flex-wrap items-center gap-3 border-b border-line2 px-4 py-2.5">
              <span className="font-mono text-[10.5px] font-bold tracking-[0.12em] text-muted uppercase rtl:tracking-normal">
                {t("count", { n: shown.length })}
              </span>
              <span className="flex-1" />
              <label className="flex h-8 items-center gap-2 rounded-md border border-line bg-input px-2.5 focus-within:border-line-hi">
                <Icon name="search" size={13} className="text-muted" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("filters.search")}
                  aria-label={t("filters.search")}
                  className="w-44 min-w-0 border-0 bg-transparent text-[12.5px] text-text outline-none placeholder:text-faint"
                  data-testid="staff-search"
                />
              </label>
            </div>
            {shown.length === 0 ? (
              <p className="m-0 px-4 py-8 text-center text-[13.5px] text-muted" data-testid="staff-empty">
                {t("empty")}
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {shown.map((a) => (
                  <AccountRow
                    key={a.id}
                    account={a}
                    self={props.meId === a.id}
                    guards={rowGuards(a, props.meId, all)}
                    busy={props.rows.busyId === a.id}
                    error={props.rows.error?.id === a.id ? props.rows.error.code : null}
                    callbacks={callbacks}
                  />
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>
    </ModerationFrame>
  );
}

function Segments<T extends string>({
  aria,
  options,
  value,
  onChange,
  label,
  testId,
}: {
  aria: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label: (value: T) => string;
  testId: string;
}) {
  return (
    <div
      role="group"
      aria-label={aria}
      className="inline-flex h-10 items-center gap-0.5 rounded-lg border border-line bg-input p-[3px]"
      data-testid={testId}
    >
      {options.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={cn(
            SEG,
            v === value
              ? "bg-panel text-text shadow-[inset_0_-2px_0_var(--tint)]"
              : "bg-transparent text-muted hover:text-text",
          )}
        >
          {label(v)}
        </button>
      ))}
    </div>
  );
}
