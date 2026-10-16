"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { cn, focusRing } from "@/lib/utils";

import type { NotificationView } from "../notifications";

export interface NotificationRowProps {
  item: NotificationView;
  /** "il y a 5 min", or the time of an older day. */
  when: string;
  unreadLabel: string;
  onOpen: () => void;
  /** The full page's row is a little roomier than the bell's. */
  size?: "popover" | "page";
}

/**
 * One notification (home-desktop, the bell's popover): the kind's icon in a small tile, its
 * neutral sentence (bold while unread), when, and the red unread dot. A link when the payload
 * names a page (`notificationHref`), a button that only marks it read otherwise. Used by the bell
 * and by the full page (`/notifications`).
 */
export function NotificationRow({
  item,
  when,
  unreadLabel,
  onOpen,
  size = "popover",
}: NotificationRowProps) {
  const t = useTranslations("shell.notifications");
  const body = (
    <>
      <span
        aria-hidden="true"
        className="flex size-[34px] shrink-0 items-center justify-center rounded-md border border-line2 bg-input text-muted"
      >
        <Icon name={item.icon} size={16} strokeWidth={2.2} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            "leading-[1.4]",
            size === "page" ? "text-[14px]" : "text-[13.5px]",
            item.read ? "font-medium text-muted" : "font-semibold text-text",
          )}
        >
          {t(item.key)}
        </span>
        <span className="font-mono text-[11.5px] text-faint">{when}</span>
      </span>
      {item.read ? null : (
        <span role="img" aria-label={unreadLabel} className="size-2 shrink-0 rounded-full bg-red" />
      )}
      {size === "page" && item.href ? (
        <Icon
          name="chevronRight"
          size={16}
          strokeWidth={2.2}
          className="shrink-0 text-faint rtl:rotate-180"
        />
      ) : null}
    </>
  );
  const row = cn(
    "flex w-full items-center gap-3 text-start hover:bg-panel2",
    size === "page" ? "min-h-[68px] px-5 py-3" : "min-h-16 px-4 py-2.5",
  );
  return item.href ? (
    <Link href={item.href} onClick={onOpen} className={cn(row, focusRing)}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onOpen} className={cn(row, "cursor-pointer", focusRing)}>
      {body}
    </button>
  );
}
