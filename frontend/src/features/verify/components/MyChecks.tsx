"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { api, unwrap, useMe, type components } from "@/lib/api";
import { cn } from "@/lib/utils";

import { SUMMARY_CODES } from "../data";
import styles from "../verify.module.css";

type Checks = components["schemas"]["MyChecksOut"];
type Check = Checks["followed"][number];

/**
 * "Vos vérifications récentes" (drawing idle): the stores the reader follows (told when they change),
 * then their other checks, each with what changed since that check. Private, never a number.
 */
export function MyChecks({ onOpen }: { onOpen: (link: string) => void }) {
  const t = useTranslations("verify.checks");
  const { isSignedIn } = useMe();
  const [checks, setChecks] = useState<Checks | null>(null);

  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    unwrap(api.GET("/api/v1/me/checks", { signal: controller.signal })).then(
      setChecks,
      () => undefined,
    );
    return () => controller.abort();
  }, [isSignedIn]);

  if (!checks || checks.followed.length + checks.recent.length === 0) return null;

  const forget = async (id: string) => {
    setChecks((prev) =>
      prev ? { ...prev, recent: prev.recent.filter((c) => c.id !== id) } : prev,
    );
    await unwrap(
      api.DELETE("/api/v1/me/checks/{check_id}", { params: { path: { check_id: id } } }),
    ).catch(() => undefined);
  };

  return (
    <section
      aria-labelledby="my-checks"
      className={cn(styles.block, "mt-4 p-0")}
      data-testid="my-checks"
    >
      <div className="flex flex-wrap items-center gap-2.5 border-b border-line2 px-5 py-3.5">
        <Icon name="clock" size={15} strokeWidth={2.2} className="text-red-text" />
        <h2 id="my-checks" className="m-0 font-display text-[16px] font-bold">
          {t("title")}
        </h2>
        <span className={styles.chip}>{t("private")}</span>
        <span className="flex-1" />
        <span className="text-[12.5px] text-muted">{t("note")}</span>
      </div>
      {checks.followed.length > 0 ? (
        <Group k={t("followedK")} rows={checks.followed} followed onOpen={onOpen} onForget={null} />
      ) : null}
      {checks.recent.length > 0 ? (
        <Group
          k={t("recentK")}
          rows={checks.recent}
          followed={false}
          onOpen={onOpen}
          onForget={forget}
        />
      ) : null}
    </section>
  );
}

function Group({
  k,
  rows,
  followed,
  onOpen,
  onForget,
}: {
  k: string;
  rows: Check[];
  followed: boolean;
  onOpen: (link: string) => void;
  onForget: ((id: string) => void) | null;
}) {
  const t = useTranslations("verify.checks");
  const tiers = useTranslations("tiers");
  const changes = useTranslations("verify.report.change");
  const summary = useTranslations("verify.checks.summary");
  const format = useFormatter();
  return (
    <div className="px-5 py-3">
      <div className={styles.k}>{k}</div>
      <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
        {rows.map((c, i) => {
          const name = c.store.name ?? c.store.handle ?? c.store.url;
          return (
            <li key={c.id ?? `${c.store.url}-${i}`} className="flex flex-wrap items-center gap-3">
              <span aria-hidden="true" className={cn(styles.mark, "size-9 rounded-md text-[12px]")}>
                {name.replace(/^@/, "").slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-[14px]">
                  <strong>{name}</strong>
                  <span className="font-mono text-[12px] text-muted">{c.store.handle ?? ""}</span>
                  {followed ? <span className={styles.chip}>{t("followedTag")}</span> : null}
                </span>
                <span className="block text-[12.5px] text-muted">
                  {tiers(`${c.tier}.label` as never)}
                  {c.summary.length > 0
                    ? ` · ${c.summary
                        .map((s) =>
                          SUMMARY_CODES.includes(s.code as (typeof SUMMARY_CODES)[number])
                            ? summary(s.code as (typeof SUMMARY_CODES)[number], { n: s.n })
                            : String(s.n),
                        )
                        .join(" · ")}`
                    : ""}
                </span>
              </span>
              <span className="text-end text-[12.5px]">
                <span className="block font-mono text-[11.5px] text-faint">
                  {c.checked_at
                    ? format.dateTime(new Date(c.checked_at), { day: "numeric", month: "short" })
                    : t("never")}
                </span>
                <span
                  className={cn(
                    "block font-bold",
                    c.changes.length > 0 ? "text-red-text" : "text-muted",
                  )}
                >
                  {c.changes.length > 0
                    ? c.changes
                        .map((ch) => changes(ch.kind as never, { n: ch.n } as never))
                        .join(" · ")
                    : t("nothingNew")}
                </span>
              </span>
              <button type="button" className={styles.link} onClick={() => onOpen(c.store.url)}>
                {t("again")} ›
              </button>
              {onForget && c.id ? (
                <button
                  type="button"
                  className="border-0 bg-transparent p-0 text-[12px] text-muted underline"
                  onClick={() => onForget(c.id!)}
                >
                  {t("forget")}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
