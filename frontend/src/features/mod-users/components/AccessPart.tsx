"use client";

import { useTranslations } from "next-intl";

import { Button, Icon, Mono, type IconName } from "@/components/ui";

import { keyOf, type Account, type ShortcutAction } from "../data";
import { AdminOnlyLine, KeyHint, RoleChip, SectionLabel } from "./parts";

/** The rows of "Accès" (adding one = one item; its words in modUsers.access.<id>). */
const ROWS = [
  { id: "role", icon: "moderator", action: "role", adminOnly: true },
  { id: "phone", icon: "phone", action: "reveal", adminOnly: true },
  { id: "sessions", icon: "signOut", action: "signOut", adminOnly: true },
  { id: "freePhone", icon: "refresh", action: "freePhone", adminOnly: false },
] as const satisfies readonly {
  id: string;
  icon: IconName;
  action: ShortcutAction;
  adminOnly: boolean;
}[];

/**
 * "Accès": the role (admin), the number (admin, audited reveal), the sessions (admin), and the
 * number of a deleted account, which staff can free so it signs up again as a new account.
 */
export function AccessPart({
  account,
  isAdmin,
  isMe,
  revealed,
  onAction,
}: {
  account: Account;
  isAdmin: boolean;
  isMe: boolean;
  revealed: string | null;
  onAction: (a: ShortcutAction) => void;
}) {
  const t = useTranslations("modUsers.access");
  const deleted = account.status === "deleted";
  return (
    <section
      className="rounded-xl border border-line bg-panel p-4"
      aria-labelledby="access-k"
      data-testid="part-access"
    >
      <SectionLabel id="access-k" icon="padlock">
        {t("title")}
      </SectionLabel>
      <ul className="m-0 mt-2 list-none divide-y divide-line2 p-0">
        {ROWS.map((row) => {
          const usable =
            (isAdmin || !row.adminOnly) &&
            (row.id !== "freePhone" || deleted) &&
            !(isMe && row.id === "role");
          return (
            <li
              key={row.id}
              className="flex flex-wrap items-center gap-3 py-3"
              data-testid={`access-${row.id}`}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-panel2 text-muted">
                <Icon name={row.icon} size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="flex flex-wrap items-center gap-2 text-[14px]">
                  {t(`${row.id}.title` as "role.title")}
                  {row.id === "role" ? <RoleChip role={account.role} /> : null}
                  {row.id === "phone" ? (
                    <Mono className="text-[12.5px] font-normal whitespace-nowrap text-muted">
                      {revealed ?? account.phone}
                    </Mono>
                  ) : null}
                </strong>
                <span className="block text-[12.5px] text-muted">
                  {row.id === "freePhone" && !deleted
                    ? t("freePhone.notDeleted")
                    : t(`${row.id}.text` as "role.text")}
                </span>
              </span>
              {usable ? (
                <Button
                  size="sm"
                  variant={row.id === "freePhone" ? "primary" : "outline"}
                  onClick={() => onAction(row.action)}
                  data-testid={`access-${row.id}-btn`}
                >
                  {t(`${row.id}.button` as "role.button")}
                  <KeyHint k={keyOf(row.action)} />
                </Button>
              ) : row.adminOnly && !isAdmin ? (
                <AdminOnlyLine />
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
