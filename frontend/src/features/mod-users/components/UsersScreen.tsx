"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { ModerationFrame } from "@/features/shell";
import { Link, usePathname, useRouter } from "@/i18n";
import { useMe } from "@/lib/api";
import { moderationHref } from "@/lib/routes";

import { ENTRY_POINTS, PARTS, partOf, SHORTCUTS, type Account, type PartId } from "../data";
import { useAppeals, useRecent } from "../hooks";
import { AccountList } from "./AccountList";
import { AccountView } from "./AccountView";

/**
 * Moderation › Comptes (`/moderation/users`, one account at `/moderation/users/<id>`). An account
 * opens from the toolbar's lookup (its id; its phone number for administrators), from the list
 * (recent accounts, accounts with a sanction appeal waiting: full width until one is opened, then
 * on the start side), or from a claim, a ticket, an appeal. The chosen part of an account stays in
 * the address (`?part=`), so a link opens the same view. "?" holds the keys and where accounts
 * come from.
 */
export function UsersScreen({ id }: { id?: string }) {
  const t = useTranslations("modUsers");
  const { me } = useMe();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const isAdmin = me?.role === "admin";
  const part = partOf(params.get("part"), isAdmin);
  const [round, setRound] = useState(0);
  const refresh = useCallback(() => setRound((n) => n + 1), []);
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
      refresh={{ onRefresh: refresh, testId: "users-refresh" }}
      help={{
        testId: "shortcuts-dialog",
        notes: <HelpNotes isAdmin={isAdmin} />,
        groups: [
          {
            title: t("shortcuts.title"),
            keys: SHORTCUTS.filter((s) => isAdmin || !s.adminOnly).map((s) => ({
              keys: [s.key === "Enter" ? "↵" : s.key.toUpperCase()],
              label: t(`shortcuts.${s.action}`),
            })),
          },
        ],
      }}
    >
      {me ? (
        <Workspace
          id={id ?? null}
          part={part}
          viewer={{ id: me.id, role: me.role }}
          round={round}
        />
      ) : null}
    </ModerationFrame>
  );
}

/** The "?" popover's notes: how the toolbar finds an account, where else accounts come from. */
function HelpNotes({ isAdmin }: { isAdmin: boolean }) {
  const t = useTranslations("modUsers.search");
  return (
    <>
      <p className="m-0">
        <strong className="text-text">{t("title")}.</strong> {t("text")}{" "}
        {isAdmin ? t("phoneNote") : t("moderatorNote")}
      </p>
      <div>
        <p className="m-0 mb-1.5 font-mono text-[10.5px] tracking-[0.12em] uppercase">
          {t("fromTitle")}
        </p>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {ENTRY_POINTS.map((e) => (
            <li key={e.section}>
              <Link
                href={moderationHref(e.section)}
                className="flex items-start gap-2 rounded-sm px-1.5 py-1 text-text no-underline hover:bg-panel2"
              >
                <Icon name={e.icon} size={14} className="mt-0.5 shrink-0 text-muted" />
                <span className="min-w-0">
                  <strong className="block text-[12.5px]">
                    {t(`from.${e.section}.title` as "from.claims.title")}
                  </strong>
                  <span className="block text-[12px] text-muted">
                    {t(`from.${e.section}.text` as "from.claims.text")}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function Workspace({
  id,
  part,
  viewer,
  round,
}: {
  id: string | null;
  part: PartId;
  viewer: { id: string; role: string };
  /** "Actualiser": a new round reads the list and the open account again. */
  round: number;
}) {
  const router = useRouter();
  const recent = useRecent(viewer.id);
  const { appeals, failed, reload: reloadAppeals } = useAppeals();
  useEffect(() => {
    if (round) reloadAppeals();
  }, [round, reloadAppeals]);
  const hrefOf = useCallback(
    (to: string) => `${moderationHref("users", to)}${part !== "facts" ? `?part=${part}` : ""}`,
    [part],
  );
  const { remember } = recent;
  const onLoaded = useCallback((a: Account) => remember(a), [remember]);
  const list = (
    <AccountList
      wide={!id}
      className={id ? "max-lg:hidden" : undefined}
      recent={recent.rows}
      appeals={appeals}
      appealsFailed={failed}
      currentId={id}
      hrefOf={hrefOf}
      onOpen={(to) => router.push(hrefOf(to))}
      onForget={recent.forget}
    />
  );
  if (!id) return <div data-testid="mod-users">{list}</div>;
  return (
    <div
      className="grid items-start gap-4 lg:grid-cols-[minmax(300px,370px)_minmax(0,1fr)]"
      data-testid="mod-users"
    >
      {list}
      <div className="min-w-0">
        <AccountView
          key={id}
          id={id}
          part={part}
          viewer={viewer}
          appeals={appeals}
          onLoaded={onLoaded}
          onDecided={reloadAppeals}
          refreshKey={round}
        />
      </div>
    </div>
  );
}
