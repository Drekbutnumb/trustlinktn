"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Skeleton } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { toSegments } from "@/lib/masked-text";
import { cn } from "@/lib/utils";

import { getThread, type DisputeThread } from "../api";
import styles from "../home.module.css";
import { Masked } from "./Masked";

/**
 * "Voir plus" on a card: the thread in short (drawing "open: the thread in short"), every entry's
 * side, kind, date and first lines. The turns, the writing and the proof viewer stay on the page.
 */
export function ThreadInShort({ caseNumber }: { caseNumber: string }) {
  const t = useTranslations("home.short");
  const format = useFormatter();
  const [thread, setThread] = useState<DisputeThread | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getThread(caseNumber, controller.signal).then(setThread, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [caseNumber]);

  if (failed) return <p className="mt-3 mb-0 text-[13px] text-muted">{t("error")}</p>;
  if (!thread) return <Skeleton className="mt-3 h-24 rounded-md" />;

  return (
    <ol
      className="m-0 mt-3.5 flex list-none flex-col gap-2.5 border-s-2 border-line2 ps-3.5"
      data-testid="thread-in-short"
    >
      {thread.entries.map((e) => (
        <li key={e.number} className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <strong className={e.side === "claimant" ? "text-buyer" : "text-seller"}>
              {e.side === "claimant" ? t("buyer") : thread.respondent.name}
            </strong>
            <span className={styles.chip}>
              {t(
                `kind.${e.kind === "opening" ? "claim" : e.kind === "correction" ? "addition" : "reply"}`,
              )}
            </span>
            <span className="font-mono text-[11.5px] text-faint">
              {format.dateTime(new Date(e.at), { day: "2-digit", month: "2-digit" })}
            </span>
            {e.proofs.length ? (
              <span className="text-faint">· {t("proofs", { n: e.proofs.length })}</span>
            ) : null}
          </div>
          <p className={cn("mt-0.5 mb-0 text-[13.5px] leading-[1.5]", styles.clamp2)}>
            {e.text.withheld ? (
              <em className="text-muted">{t("withheld")}</em>
            ) : (
              <Masked segments={toSegments(e.text)} />
            )}
          </p>
        </li>
      ))}
    </ol>
  );
}
