"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { api, unwrap } from "@/lib/api";
import { storeHref } from "@/lib/routes";

import styles from "../verify.module.css";

/**
 * "Cette page fait partie de la boutique X sur TrustLinkTN": the checked page is one its verified
 * owner linked to her store (a store born here, or another page of the same store), with the way
 * to that store's page. Nothing for a store's own page or a page with no store page.
 */
export function StoreHome({ profileId }: { profileId: string }) {
  const t = useTranslations("verify.report");
  const [home, setHome] = useState<{ slug: string; name: string } | null>(null);
  useEffect(() => {
    let alive = true;
    unwrap(
      api.GET("/api/v1/public/stores/by-profile/{profile_id}", {
        params: { path: { profile_id: profileId } },
      }),
    ).then(
      (out) => alive && out.linked && setHome({ slug: out.slug, name: out.name ?? out.slug }),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [profileId]);
  if (!home) return null;
  return (
    <p
      className="m-0 mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] text-muted"
      data-testid="report-store-home"
    >
      <Icon name="link" size={13} strokeWidth={2.2} />
      <span>
        {t.rich("linkedPage", {
          name: home.name,
          b: (chunks) => <strong className="text-text">{chunks}</strong>,
        })}
      </span>
      <Link href={storeHref(home.slug)} className={styles.quietLink}>
        {t("seeStore")} ›
      </Link>
    </p>
  );
}
