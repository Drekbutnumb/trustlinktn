"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, EmptyState, Icon, Skeleton, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { moderationHref } from "@/lib/routes";

import {
  allowedKinds,
  appealsBySanction,
  isUuid,
  NAMED_SANCTION_KINDS,
  sanctionPermission,
  sanctionState,
  type Account,
  type PartId,
  type Sanction,
  type ShortcutAction,
  type StaffAppeal,
} from "../data";
import { useAccount, useErrorText, useShortcuts } from "../hooks";
import { AccessPart } from "./AccessPart";
import { AccountHeader, FactsStrip } from "./AccountHeader";
import { ActionBar } from "./ActionBar";
import {
  FreePhoneDialog,
  LiftDialog,
  RevealDialog,
  RoleDialog,
  SanctionDialog,
  SignOutDialog,
} from "./Dialogs";
import { FactsPart } from "./FactsPart";
import { HistoryPart } from "./HistoryPart";
import { SanctionsPart } from "./SanctionsPart";

type Open =
  | { kind: "sanction" | "freePhone" | "role" | "reveal" | "signOut" }
  | { kind: "lift"; sanction: Sanction }
  | null;

/**
 * One account for staff: who it is, its facts, then the chosen part (Faits, Sanctions, Accès,
 * Journal), and the sticky bar of decisions. Every decision asks in a dialog, then says what
 * changed in a toast, reloads the account and the tab numbers.
 */
export function AccountView({
  id,
  part,
  viewer,
  appeals,
  onLoaded,
  onDecided,
  refreshKey = 0,
}: {
  id: string;
  part: PartId;
  viewer: { id: string; role: string };
  appeals: StaffAppeal[] | null;
  onLoaded: (a: Account) => void;
  onDecided: () => void;
  /** The toolbar's "Actualiser": a new value reads the account again (it stays on screen). */
  refreshKey?: number;
}) {
  const t = useTranslations("modUsers.account");
  const isAdmin = viewer.role === "admin";
  const valid = isUuid(id);
  const { account, error, loading, reload, replace } = useAccount(id, isAdmin);
  const errorText = useErrorText();
  const [open, setOpen] = useState<Open>(null);
  const [revealed, setRevealed] = useState<{ id: string; phone: string } | null>(null);
  const [round, setRound] = useState(0);
  // moved on after every decision, so a sanction given a moment ago reads as active
  const [now, setNow] = useState(() => Date.now());
  const phone = revealed?.id === id ? revealed.phone : null;

  useEffect(() => {
    if (account) onLoaded(account);
  }, [account, onLoaded]);
  useEffect(() => {
    if (refreshKey) reload();
  }, [refreshKey, reload]);

  const kindName = useTranslations("modUsers.sanction.kinds");
  const nameOf = (k: string) =>
    NAMED_SANCTION_KINDS.includes(k) ? kindName(`${k}.title` as "filing_suspended.title") : k;

  const after = (fact: string) => {
    toast.success(fact);
    reload();
    refreshModCounts();
    onDecided();
    setNow(Date.now());
    setRound((n) => n + 1);
  };

  const isMe = account?.id === viewer.id;
  const liftable = account?.sanctions.find((s) => {
    const st = sanctionState(s, now);
    return (
      (st === "active" || st === "scheduled") &&
      sanctionPermission(viewer, account, s.kind) === "ok"
    );
  });
  const run: Partial<Record<ShortcutAction, () => void>> = account
    ? {
        ...(allowedKinds(viewer, account).length && account.status !== "deleted"
          ? { sanction: () => setOpen({ kind: "sanction" }) }
          : {}),
        ...(liftable ? { lift: () => setOpen({ kind: "lift", sanction: liftable }) } : {}),
        ...(account.status === "deleted"
          ? { freePhone: () => setOpen({ kind: "freePhone" }) }
          : {}),
        ...(isAdmin && !isMe ? { role: () => setOpen({ kind: "role" }) } : {}),
        ...(isAdmin && !phone ? { reveal: () => setOpen({ kind: "reveal" }) } : {}),
        ...(isAdmin ? { signOut: () => setOpen({ kind: "signOut" }) } : {}),
      }
    : {};
  const adminOnly = () => toast.info(t("adminOnlyKey"));
  useShortcuts(
    {
      ...run,
      ...(!isAdmin ? { role: adminOnly, reveal: adminOnly, signOut: adminOnly } : {}),
      copy: () =>
        void navigator.clipboard
          ?.writeText(id)
          .then(() => toast.success(t("copied")))
          .catch(() => undefined),
    },
    !!account && open === null,
  );

  if (!valid || (error instanceof ApiError && (error.status === 404 || error.status === 422)))
    return (
      <EmptyState
        bordered
        icon={<Icon name="user" size={20} />}
        title={t("notFound")}
        text={t("notFoundText")}
        action={
          <Button asChild variant="outline" size="sm">
            <Link href={moderationHref("users")}>{t("backToSearch")}</Link>
          </Button>
        }
        data-testid="account-not-found"
      />
    );
  if (error && !account)
    return (
      <EmptyState
        bordered
        icon={<Icon name="alert" size={20} />}
        title={errorText(error)}
        action={
          <Button variant="outline" size="sm" onClick={reload}>
            {t("retry")}
          </Button>
        }
        data-testid="account-error"
      />
    );
  if (!account)
    return (
      <div className="flex flex-col gap-4" aria-busy="true" data-testid="account-loading">
        <Skeleton className="h-[132px] rounded-xl" />
        <Skeleton className="h-[176px] rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );

  const appealIds = appeals ? appealsBySanction(appeals, account.id) : {};
  const close = () => setOpen(null);
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="account" aria-busy={loading}>
      <Link
        href={moderationHref("users")}
        className="inline-flex items-center gap-1.5 text-[13px] font-bold text-muted no-underline hover:text-text lg:hidden"
      >
        <Icon name="arrowLeft" size={14} className="rtl:rotate-180" />
        {t("back")}
      </Link>
      <AccountHeader
        account={account}
        revealed={phone}
        onHide={() => setRevealed(null)}
        isMe={isMe}
      />
      <FactsStrip account={account} />
      {part === "facts" ? <FactsPart account={account} appealIds={appealIds} /> : null}
      {part === "sanctions" ? (
        <SanctionsPart
          account={account}
          viewer={viewer}
          appealIds={appealIds}
          onNew={run.sanction ?? null}
          onLift={(s) => setOpen({ kind: "lift", sanction: s })}
          now={now}
        />
      ) : null}
      {part === "access" ? (
        <AccessPart
          account={account}
          isAdmin={isAdmin}
          isMe={isMe}
          revealed={phone}
          onAction={(a) => run[a]?.()}
        />
      ) : null}
      {part === "history" && isAdmin ? <HistoryPart userId={account.id} round={round} /> : null}
      <ActionBar run={run} showAdminLine={!isAdmin} />

      {open?.kind === "sanction" ? (
        <SanctionDialog
          account={account}
          viewer={viewer}
          onClose={close}
          onDone={(s) => after(t("done.sanction", { kind: nameOf(s.kind) }))}
        />
      ) : null}
      {open?.kind === "lift" ? (
        <LiftDialog
          sanction={open.sanction}
          onClose={close}
          onDone={(s) => after(t("done.lift", { kind: nameOf(s.kind) }))}
        />
      ) : null}
      {open?.kind === "freePhone" ? (
        <FreePhoneDialog
          account={account}
          onClose={close}
          onDone={() => after(t("done.freePhone"))}
        />
      ) : null}
      {open?.kind === "role" ? (
        <RoleDialog
          account={account}
          onClose={close}
          onDone={(a) => {
            replace(a);
            after(t("done.role"));
          }}
        />
      ) : null}
      {open?.kind === "reveal" ? (
        <RevealDialog
          account={account}
          onClose={close}
          onDone={(p) => {
            setRevealed({ id: account.id, phone: p });
            toast.success(t("done.reveal"));
            setRound((n) => n + 1);
          }}
        />
      ) : null}
      {open?.kind === "signOut" ? (
        <SignOutDialog
          account={account}
          onClose={close}
          onDone={(n) => after(t("done.signOut", { n }))}
        />
      ) : null}
    </div>
  );
}
