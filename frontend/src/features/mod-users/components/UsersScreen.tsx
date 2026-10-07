"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { ModerationFrame } from "@/features/shell";
import { usePathname, useRouter } from "@/i18n";
import { useMe } from "@/lib/api";
import { moderationHref } from "@/lib/routes";

import { PARTS, partOf, type Account, type PartId } from "../data";
import { useAppeals, useRecent } from "../hooks";
import { AccountList } from "./AccountList";
import { AccountView } from "./AccountView";
import { SearchPanel } from "./SearchPanel";
import { ShortcutsButton } from "./ShortcutsHelp";

/**
 * Moderation › Comptes (`/moderation/users`, one account at `/moderation/users/<id>`): on a
 * desktop the list on the start side (recent accounts, accounts with an appeal waiting) and the
 * open account (or the search) beside it; on a phone the list, then the account. The chosen part
 * of an account stays in the address (`?part=`), so a link opens the same view.
 */
export function UsersScreen({ id }: { id?: string }) {
  const t = useTranslations("modUsers");
  const { me } = useMe();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const isAdmin = me?.role === "admin";
  const part = partOf(params.get("part"), isAdmin);
  const subs = id
    ? PARTS.filter((p) => isAdmin || !p.adminOnly).map((p) => ({
        id: p.id,
        label: t(`parts.${p.id}` as "parts.facts"),
      }))
    : undefined;
  return (
    <ModerationFrame
      section="users"
      subs={subs}
      sub={id ? part : null}
      onSub={(p) => router.replace(`${pathname}?part=${p}`, { scroll: false })}
      actions={<ShortcutsButton isAdmin={isAdmin} />}
    >
      {me ? <Workspace id={id ?? null} part={part} viewer={{ id: me.id, role: me.role }} /> : null}
    </ModerationFrame>
  );
}

function Workspace({
  id,
  part,
  viewer,
}: {
  id: string | null;
  part: PartId;
  viewer: { id: string; role: string };
}) {
  const router = useRouter();
  const recent = useRecent(viewer.id);
  const { appeals, failed, reload: reloadAppeals } = useAppeals();
  const isAdmin = viewer.role === "admin";
  const hrefOf = useCallback(
    (to: string) => `${moderationHref("users", to)}${part !== "facts" ? `?part=${part}` : ""}`,
    [part],
  );
  const { remember } = recent;
  const onLoaded = useCallback((a: Account) => remember(a), [remember]);
  return (
    <div
      className="grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]"
      data-testid="mod-users"
    >
      <AccountList
        className={id ? "max-lg:hidden" : "max-lg:order-2"}
        recent={recent.rows}
        appeals={appeals}
        appealsFailed={failed}
        currentId={id}
        hrefOf={hrefOf}
        onOpen={(to) => router.push(hrefOf(to))}
        onForget={recent.forget}
      />
      <div className="min-w-0">
        {id ? (
          <AccountView
            key={id}
            id={id}
            part={part}
            viewer={viewer}
            appeals={appeals}
            onLoaded={onLoaded}
            onDecided={reloadAppeals}
          />
        ) : (
          <SearchPanel
            isAdmin={isAdmin}
            onFound={(a) => {
              remember(a);
              router.push(moderationHref("users", a.id));
            }}
            onOpenId={(to) => router.push(moderationHref("users", to))}
          />
        )}
      </div>
    </div>
  );
}
