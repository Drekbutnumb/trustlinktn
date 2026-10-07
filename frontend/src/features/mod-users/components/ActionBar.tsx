"use client";

import { useTranslations } from "next-intl";

import { Button, Icon, type IconName } from "@/components/ui";

import { keyOf, type ShortcutAction } from "../data";
import { AdminOnlyLine, KeyHint } from "./parts";

/** The decisions of the bar, in order (adding one = one item; its words in modUsers.bar). */
const BAR = [
  { action: "sanction", icon: "scale", primary: true },
  { action: "lift", icon: "check", primary: false },
  { action: "freePhone", icon: "refresh", primary: false },
  { action: "role", icon: "moderator", primary: false },
  { action: "reveal", icon: "eye", primary: false },
  { action: "signOut", icon: "signOut", primary: false },
] as const satisfies readonly { action: ShortcutAction; icon: IconName; primary: boolean }[];

/**
 * The sticky bar under the account: every decision this viewer can take now, each with its key.
 * A moderator sees one line where the admin decisions would be.
 */
export function ActionBar({
  run,
  showAdminLine,
}: {
  /** The decisions available now (a missing one is not shown). */
  run: Partial<Record<ShortcutAction, () => void>>;
  showAdminLine: boolean;
}) {
  const t = useTranslations("modUsers.bar");
  const shown = BAR.filter((b) => run[b.action]);
  if (!shown.length && !showAdminLine) return null;
  return (
    <div
      role="toolbar"
      aria-label={t("aria")}
      className="sticky bottom-3 z-[4] flex flex-wrap items-center gap-2 rounded-xl border border-line-hi bg-bg/95 px-3 py-2.5 shadow-lg backdrop-blur max-xl:bottom-[76px]"
      data-testid="account-actions"
    >
      {shown.map((b) => (
        <Button
          key={b.action}
          size="sm"
          variant={b.primary ? "primary" : "outline"}
          onClick={run[b.action]}
          data-testid={`bar-${b.action}`}
        >
          <Icon name={b.icon} size={14} />
          {t(b.action)}
          <KeyHint k={keyOf(b.action)} />
        </Button>
      ))}
      <span className="flex-1" />
      {showAdminLine ? <AdminOnlyLine /> : null}
    </div>
  );
}
