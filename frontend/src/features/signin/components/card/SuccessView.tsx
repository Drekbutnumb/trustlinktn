"use client";

/**
 * Signed in (drawing: the "done" screen): the green check drawing itself, "Bon retour,
 * @pseudo." from the loaded profile (`useAuth().user`), a chip with the unread notifications
 * when there are some, how the visitor got in, and a red bar filling for 2.4 s before the page
 * goes back to the `?next=` path (app paths only) or to the home page.
 */
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { AnimatedCheck } from "@/components/motion";
import { useRouter } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { SigninVia } from "./logic";
import styles from "../../signin.module.css";

/** Drawing `.tl-bar`: the time the welcome stays before the redirect. */
export const REDIRECT_MS = 2400;

export interface SuccessViewProps {
  via: SigninVia;
  /** The `?next=` path; `null` = the home page. */
  next: string | null;
  /** This sign-in cancelled a pending account deletion (ACC-7): one more line, more time to read. */
  restored?: boolean;
}

export function SuccessView({ via, next, restored = false }: SuccessViewProps) {
  const t = useTranslations("signin.done");
  const router = useRouter();
  const { user } = useAuth();
  const nickname = user?.nickname ?? null;
  const unread = user?.unread_notifications ?? 0;

  useEffect(() => {
    const id = setTimeout(
      () => router.push(next ?? ROUTES.landing),
      restored ? REDIRECT_MS * 2 : REDIRECT_MS,
    );
    return () => clearTimeout(id);
  }, [router, next, restored]);

  return (
    <div
      role="status"
      data-slot="signin-done"
      className={cn(styles.up, "flex flex-col items-center gap-4 pt-2.5 pb-1 text-center")}
    >
      <span
        aria-hidden="true"
        className={cn(
          styles.pop,
          styles.doneCheck,
          "flex size-16 items-center justify-center rounded-full bg-green text-black",
        )}
      >
        <AnimatedCheck
          size={30}
          strokeWidth={3}
          stroke="currentColor"
          delay={0.25}
          duration={0.6}
        />
      </span>
      <h1 className="m-0 font-display text-[30px] font-bold tracking-[-0.02em]">
        {nickname
          ? t.rich("title", {
              nickname,
              nick: (chunks) => (
                <span dir="ltr" className="text-red-text">
                  {chunks}
                </span>
              ),
            })
          : t("titleNoName")}
      </h1>
      <span className="flex flex-wrap justify-center gap-2">
        {unread > 0 ? (
          <span
            data-slot="unread"
            className="flex h-[26px] items-center gap-1.5 rounded-full bg-panel2 px-2.5 text-[12.5px] font-bold"
          >
            <span aria-hidden="true" className="size-1.5 rounded-full bg-red" />
            {t("unread", { count: unread })}
          </span>
        ) : null}
        <span
          data-slot="via"
          className="flex h-[26px] items-center rounded-full bg-panel2 px-2.5 text-[12.5px] font-bold text-muted"
        >
          {t(`via.${via}`)}
        </span>
      </span>
      {restored ? (
        <p data-slot="restored" className="m-0 text-[13.5px] font-bold text-green">
          {t("restored")}
        </p>
      ) : null}
      <div className="mt-1 flex w-full flex-col gap-2">
        <div aria-hidden="true" className="h-1 overflow-hidden rounded-[2px] bg-line2">
          <span className={styles.bar} />
        </div>
        <span className="text-[12.5px] text-muted">{next ? t("backTo") : t("backHome")}</span>
      </div>
    </div>
  );
}
