"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { LogoMark } from "@/components/brand";
import { Button, Icon } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { logout } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

export function NoAccess() {
  const t = useTranslations("staffConsole");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    try {
      await logout();
    } catch {
    } finally {
      setBusy(false);
      router.replace(ROUTES.consoleSignIn);
    }
  };
  return (
    <main
      id="main"
      className="flex min-h-svh flex-1 flex-col items-center justify-center px-4 py-16 [background:var(--bg-glow),var(--bg-grid)] [background-size:auto,var(--bg-grid-size)]"
    >
      <div
        className="relative flex w-full max-w-[440px] flex-col gap-4 rounded-xl border border-line bg-paper p-7 shadow-lg"
        data-testid="moderation-denied"
      >
        <span aria-hidden="true" className="tl-gb" />
        <span className="flex items-center gap-2.5">
          <LogoMark size={24} />
          <span className="font-mono text-[11px] font-bold tracking-[0.16em] text-red-text uppercase rtl:tracking-normal">
            {t("tag")}
          </span>
        </span>
        <span className="grid size-11 place-items-center rounded-tile bg-panel2 text-muted">
          <Icon name="padlock" size={20} />
        </span>
        <h1 className="m-0 font-display text-[24px] leading-tight font-bold tracking-[-0.02em]">
          {t("denied.title")}
        </h1>
        <p className="m-0 text-[14px] leading-normal text-muted">{t("denied.text")}</p>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <Button asChild>
            <Link href={ROUTES.home}>{t("denied.home")}</Link>
          </Button>
          <Button variant="outline" onClick={signOut} loading={busy}>
            {t("denied.signOut")}
          </Button>
        </div>
      </div>
    </main>
  );
}
