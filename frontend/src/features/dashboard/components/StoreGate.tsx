"use client";

import { useTranslations } from "next-intl";

import { AppPage, DashboardStoreChip } from "@/features/shell";
import { Link } from "@/i18n";
import { RequireAuth } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";

/** "Ma boutique" is for a verified store only (the gate is `has_verified_store`). */
export function StoreGate({ children }: { children: React.ReactNode }) {
  const t = useTranslations("dashboard");
  return (
    <RequireAuth
      fallback={<AppPage title={t("title")} />}
      verifiedStore
      denied={
        <AppPage title={t("title")} narrow>
          <p className="text-muted" data-testid="dashboard-denied">
            {t("denied")}{" "}
            <Link href={ROUTES.setup} className="font-bold text-text">
              {t("deniedLink")}
            </Link>
          </p>
        </AppPage>
      }
    >
      <AppPage title={t("title")} titleExtra={<DashboardStoreChip />}>
        {children}
      </AppPage>
    </RequireAuth>
  );
}
