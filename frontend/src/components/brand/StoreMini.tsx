import type { CSSProperties, ReactNode } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import styles from "./StoreMini.module.css";

const TINTS = new Set(["sable", "terracotta", "olive", "ocean", "prune", "ardoise"]);

export type StoreMiniProps = {
  kind: "store" | "company";
  name: string;
  initials: string;
  coverUrl?: string | null;
  logoUrl?: string | null;
  tint?: string | null;
  href?: string | null;
  badges?: ReactNode;
  meta?: ReactNode;
  aside?: ReactNode;
  className?: string;
};

export function StoreMini({
  kind,
  name,
  initials,
  coverUrl,
  logoUrl,
  tint,
  href,
  badges,
  meta,
  aside,
  className,
}: StoreMiniProps) {
  const company = kind === "company";
  const code = tint && TINTS.has(tint) ? tint : "ardoise";
  const vars = company
    ? undefined
    : ({
        "--st": `var(--tint-${code}-deep)`,
        "--st-hi": `var(--tint-${code})`,
      } as CSSProperties);

  return (
    <div className={cn(styles.mini, company && styles.company, className)} style={vars}>
      <div className={styles.banner} aria-hidden="true">
        {coverUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- presigned storage URL, not an optimisable asset */}
            <img src={coverUrl} alt="" className={styles.cover} loading="lazy" />
          </>
        ) : null}
        <span className={styles.dots} />
        <span className={styles.shade} />
      </div>
      <div className={styles.row}>
        <span className={styles.logo} aria-hidden="true">
          {logoUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- presigned storage URL, not an optimisable asset */}
              <img src={logoUrl} alt="" className={styles.logoImg} loading="lazy" />
            </>
          ) : company ? (
            <Icon name="van" size={20} strokeWidth={2.2} />
          ) : (
            initials
          )}
        </span>
        <div className="min-w-0 flex-1 pt-2">
          <div className="flex flex-wrap items-center gap-[7px]">
            {href ? (
              <Link
                href={href}
                className="text-[15.5px] font-bold text-text no-underline hover:underline"
              >
                {name}
              </Link>
            ) : (
              <strong className="text-[15.5px]">{name}</strong>
            )}
            {badges}
          </div>
          {meta ? <div className="mt-0.5 min-w-0">{meta}</div> : null}
        </div>
        {aside ? <div className="flex shrink-0 items-center gap-1.5 pt-2">{aside}</div> : null}
      </div>
    </div>
  );
}
