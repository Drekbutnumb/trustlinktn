"use client";

import { useTranslations } from "next-intl";

import { useLoad, useUrlParams } from "@/features/mod-stores";
import { ModerationFrame } from "@/features/shell";

import { listFlags } from "../api";
import { PARTS, partOf, SHORTCUTS, statusOf, type Part } from "../data";
import { FlagsPart } from "./FlagsPart";
import { TracePart } from "./TracePart";

/**
 * "Modération › Rapports acheteurs" (`/moderation/buyer-reports`; no drawing: built like the other
 * moderator pages). Every buyer report a store reads carries a code: a screenshot that leaks traces
 * back to the account that read it. Two parts: the accounts the nightly scan flagged (buyer checks
 * far above their orders) and the trace box. A moderator revokes an account's buyer reports (the
 * store is told, can appeal; staff give them back) or clears a flag, always with a written reason.
 * The part, the flag state and the opened flag live in the address (`?part=`, `?status=`, `?id=`).
 */
export function BuyerReportsScreen() {
  const t = useTranslations("modBuyerReports");
  const url = useUrlParams();
  const part = partOf(url.get("part"));
  const status = statusOf(url.get("status"));
  const queue = useLoad(`flags:${status}`, (signal) => listFlags(status, signal));
  const subs = PARTS.map((id) => ({
    id,
    label: t(`parts.${id}`),
    count: id === "flags" ? queue.data?.open : undefined,
  }));
  return (
    <ModerationFrame
      section="buyerReports"
      subs={subs}
      sub={part}
      onSub={(id) => url.set({ part: id === "flags" ? null : (id as Part), id: null })}
      counts={queue.data ? { buyerReports: queue.data.open } : undefined}
      refresh={{
        onRefresh: queue.reload,
        busy: queue.loading && !!queue.data,
        testId: "buyer-reports-refresh",
      }}
      help={{
        testId: "buyer-reports-help",
        notes: (
          <>
            <p className="m-0">{t("help.code")}</p>
            <p className="m-0">{t("help.scan")}</p>
            <p className="m-0">{t("help.revoke")}</p>
          </>
        ),
        groups: [
          {
            title: t("help.keys"),
            keys: SHORTCUTS.map((k) => ({ keys: k.keys, label: t(`keys.${k.id}`) })),
          },
        ],
      }}
    >
      <div data-testid="mod-buyer-reports" data-part={part}>
        {part === "flags" ? (
          <FlagsPart
            queue={queue}
            status={status}
            onStatus={(s) => url.set({ status: s === "open" ? null : s, id: null })}
          />
        ) : (
          <TracePart />
        )}
      </div>
    </ModerationFrame>
  );
}
