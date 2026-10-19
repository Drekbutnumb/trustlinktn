"use client";

import { useTranslations } from "next-intl";

import type { Segment } from "@/lib/masked-text";

import styles from "../home.module.css";

export function Masked({ segments }: { segments: Segment[] }) {
  const t = useTranslations("home.mask");
  return (
    <>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          <span key={i}>{s.text}</span>
        ) : (
          <span
            key={i}
            role="img"
            aria-label={t(s.what)}
            title={t(s.what)}
            className={styles.maskBar}
          />
        ),
      )}
    </>
  );
}
