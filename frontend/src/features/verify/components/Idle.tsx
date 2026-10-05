"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";

import { HOW } from "../data";
import styles from "../verify.module.css";
import { MyChecks } from "./MyChecks";

/** Before any check (drawing "idle"): how it works, the reader's own checks, what is never shown. */
export function Idle({ onOpen }: { onOpen: (link: string) => void }) {
  const t = useTranslations("verify.idle");
  return (
    <>
      <div className="mt-6 grid grid-cols-3 gap-3 max-[860px]:grid-cols-1">
        {HOW.map((h, i) => (
          <div key={h.key} className={styles.howCard}>
            <span aria-hidden="true" className={styles.howIcon}>
              <Icon name={h.icon} size={16} strokeWidth={2.2} />
            </span>
            <div>
              <div className={styles.k}>
                {String(i + 1).padStart(2, "0")} · {t(`how.${h.key}.k`)}
              </div>
              <strong className="mt-0.5 block text-[15px]">{t(`how.${h.key}.title`)}</strong>
              <p className="mt-1 mb-0 text-[13.5px] leading-[1.5] text-text-soft">
                {t(`how.${h.key}.text`)}
              </p>
            </div>
          </div>
        ))}
      </div>
      <MyChecks onOpen={onOpen} />
      <p className="mt-5 mb-0 text-[13px] leading-[1.6] text-muted">{t("never")}</p>
    </>
  );
}
