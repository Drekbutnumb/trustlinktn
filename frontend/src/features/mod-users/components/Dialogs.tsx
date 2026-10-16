"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Chip, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import {
  freePhone,
  imposeSanction,
  liftSanction,
  revealPhone,
  setRole,
  signOutEverywhere,
} from "../api";
import {
  allowedKinds,
  DURATIONS,
  MAX_DAYS,
  reasonOk,
  ROLES,
  SANCTION_KINDS,
  type Account,
  type Role,
  type Sanction,
  type SanctionKind,
} from "../data";
import { Choice, DecisionDialog } from "./DecisionDialog";
import { ReasonField } from "./ReasonField";

type Viewer = { id: string; role: string };

/** A new sanction: the kind (the ones this viewer may give), how long, the reason shown to the member. */
export function SanctionDialog({
  account,
  viewer,
  onClose,
  onDone,
}: {
  account: Account;
  viewer: Viewer;
  onClose: () => void;
  onDone: (s: Sanction) => void;
}) {
  const t = useTranslations("modUsers.sanction");
  const kinds = allowedKinds(viewer, account);
  const [kind, setKind] = useState<SanctionKind | null>(kinds[0] ?? null);
  const [days, setDays] = useState<number | null>(7);
  const [custom, setCustom] = useState("");
  const [reason, setReason] = useState("");
  const customDays = custom.trim() ? Number(custom) : null;
  const customOk =
    customDays === null ||
    (Number.isInteger(customDays) && customDays >= 1 && customDays <= MAX_DAYS);
  const finalDays = customDays ?? days;
  return (
    <DecisionDialog
      title={t("title", { name: account.display_name ?? "—" })}
      description={t("text")}
      confirmLabel={t("confirm")}
      canConfirm={!!kind && customOk && reasonOk(reason)}
      onConfirm={async () => {
        onDone(
          await imposeSanction(account.id, { kind: kind!, reason: reason.trim(), days: finalDays }),
        );
      }}
      onClose={onClose}
      testId="sanction-dialog"
    >
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("kind")}
        </legend>
        {SANCTION_KINDS.filter((k) => kinds.includes(k.id)).map((k) => (
          <Choice
            key={k.id}
            name="sanction-kind"
            checked={kind === k.id}
            onChange={() => setKind(k.id)}
            icon={k.icon}
            title={t(`kinds.${k.id}.title` as "kinds.filing_suspended.title")}
            text={t(`kinds.${k.id}.effect` as "kinds.filing_suspended.effect")}
            badge={
              k.adminOnly ? (
                <Chip variant="neutral" className="border-line-hi bg-transparent text-text">
                  {t("adminKind")}
                </Chip>
              ) : null
            }
            testId={`kind-${k.id}`}
          />
        ))}
      </fieldset>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("duration")}
        </legend>
        <div className="flex flex-wrap items-center gap-1.5">
          {DURATIONS.map((d) => {
            const on = !custom.trim() && days === d;
            return (
              <button
                key={d ?? "open"}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setDays(d);
                  setCustom("");
                }}
                className={cn(
                  "h-8 rounded-full border px-3 text-[12.5px] font-bold",
                  on ? "border-text bg-text text-bg" : "border-line text-muted hover:text-text",
                )}
                data-testid="duration"
              >
                {d === null ? t("untilLifted") : t("days", { n: d })}
              </button>
            );
          })}
          <label className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line ps-3 pe-1 text-[12.5px] text-muted">
            {t("custom")}
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_DAYS}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              aria-invalid={!customOk || undefined}
              className="h-6 w-16 rounded-full border-0 bg-input px-2 text-center font-mono text-[12.5px] text-text outline-none"
            />
          </label>
        </div>
        <p className="m-0 text-[12.5px] text-muted">
          {finalDays === null ? t("endsNever") : t("endsIn", { n: finalDays })}
        </p>
      </fieldset>
      <ReasonField
        group="sanction"
        value={reason}
        onChange={setReason}
        label={t("reason")}
        hint={t("reasonHint")}
      />
      {kind === "account_suspended" ? (
        <p className="m-0 text-[12.5px] font-bold text-text">{t("signsOut")}</p>
      ) : null}
    </DecisionDialog>
  );
}

/** Lift one sanction, with a written reason (the API keeps it with the sanction). */
export function LiftDialog({
  sanction,
  onClose,
  onDone,
}: {
  sanction: Sanction;
  onClose: () => void;
  onDone: (s: Sanction) => void;
}) {
  const t = useTranslations("modUsers.lift");
  const kinds = useTranslations("modUsers.sanction.kinds");
  const format = useFormatter();
  const [reason, setReason] = useState("");
  const known = SANCTION_KINDS.some((k) => k.id === sanction.kind);
  return (
    <DecisionDialog
      title={t("title")}
      description={t("text")}
      confirmLabel={t("confirm")}
      canConfirm={reasonOk(reason)}
      onConfirm={async () => onDone(await liftSanction(sanction.id, reason.trim()))}
      onClose={onClose}
      testId="lift-dialog"
    >
      <div className="rounded-tile border border-line bg-panel2 px-3 py-2.5 text-[13px]">
        <strong className="block text-text">
          {known ? kinds(`${sanction.kind}.title` as "filing_suspended.title") : sanction.kind}
        </strong>
        <span className="text-muted">
          {t("since", {
            at: format.dateTime(new Date(sanction.starts_at), { dateStyle: "medium" }),
          })}
        </span>
        <q className="mt-1 block text-muted">{sanction.reason}</q>
      </div>
      <ReasonField group="lift" value={reason} onChange={setReason} label={t("reason")} />
    </DecisionDialog>
  );
}

/** Free the number of a deleted account: it can sign up again as a new account. */
export function FreePhoneDialog({
  account,
  onClose,
  onDone,
}: {
  account: Account;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("modUsers.freePhone");
  const [reason, setReason] = useState("");
  return (
    <DecisionDialog
      title={t("title")}
      description={t("text")}
      confirmLabel={t("confirm")}
      canConfirm={reasonOk(reason)}
      irreversible
      onConfirm={async () => {
        await freePhone(account.id, reason.trim());
        onDone();
      }}
      onClose={onClose}
      testId="free-phone-dialog"
    >
      <ul className="m-0 flex list-disc flex-col gap-1 ps-5 text-[13px] text-muted">
        <li>{t("fact1")}</li>
        <li>{t("fact2")}</li>
        <li>{t("fact3")}</li>
      </ul>
      <ReasonField
        group="freePhone"
        value={reason}
        onChange={setReason}
        label={t("reason")}
        hint={t("reasonHint")}
      />
    </DecisionDialog>
  );
}

/** Admin: a new role. The API closes every session of the account at once. */
export function RoleDialog({
  account,
  onClose,
  onDone,
}: {
  account: Account;
  onClose: () => void;
  onDone: (a: Account) => void;
}) {
  const t = useTranslations("modUsers.role");
  const roles = useTranslations("modUsers.roles");
  const [role, setChoice] = useState<Role | null>(null);
  return (
    <DecisionDialog
      title={t("title")}
      description={t("text")}
      confirmLabel={t("confirm")}
      canConfirm={role !== null && role !== account.role}
      onConfirm={async () => onDone(await setRole(account.id, role!))}
      onClose={onClose}
      testId="role-dialog"
    >
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="sr-only">{t("title")}</legend>
        {ROLES.map((r) => (
          <Choice
            key={r}
            name="role"
            checked={(role ?? account.role) === r}
            onChange={() => setChoice(r)}
            title={roles(r)}
            text={t(`what.${r}` as "what.user")}
            badge={account.role === r ? <Chip variant="neutral">{t("current")}</Chip> : null}
            testId={`role-${r}`}
          />
        ))}
      </fieldset>
      <p className="m-0 text-[12.5px] font-bold text-text">{t("signsOut")}</p>
    </DecisionDialog>
  );
}

/** Admin: the full number, once, after saying why. The API writes the display in the audit log. */
export function RevealDialog({
  account,
  onClose,
  onDone,
}: {
  account: Account;
  onClose: () => void;
  onDone: (phone: string) => void;
}) {
  const t = useTranslations("modUsers.reveal");
  const [reason, setReason] = useState("");
  return (
    <DecisionDialog
      title={t("title")}
      description={t("text")}
      confirmLabel={t("confirm")}
      canConfirm={reasonOk(reason)}
      onConfirm={async () => onDone(await revealPhone(account.id))}
      onClose={onClose}
      testId="reveal-dialog"
    >
      <p className="m-0 flex flex-wrap items-center gap-2 text-[13px] text-muted">
        {t("masked")} <Mono className="text-text">{account.phone}</Mono>
      </p>
      <ReasonField
        group="reveal"
        value={reason}
        onChange={setReason}
        label={t("reason")}
        hint={t("reasonHint")}
      />
    </DecisionDialog>
  );
}

/** Admin: close every session of the account. */
export function SignOutDialog({
  account,
  onClose,
  onDone,
}: {
  account: Account;
  onClose: () => void;
  onDone: (n: number) => void;
}) {
  const t = useTranslations("modUsers.signOut");
  return (
    <DecisionDialog
      title={t("title", { name: account.display_name ?? "—" })}
      description={t("text")}
      confirmLabel={t("confirm")}
      canConfirm
      onConfirm={async () => onDone(await signOutEverywhere(account.id))}
      onClose={onClose}
      testId="sign-out-dialog"
    />
  );
}
