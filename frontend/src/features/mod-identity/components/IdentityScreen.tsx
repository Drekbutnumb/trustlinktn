"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";

import { useLoad, useUrlParams } from "@/features/mod-stores";
import { ModerationFrame } from "@/features/shell";

import { listSuggestions } from "../api";
import { PARTS, partOf, SHORTCUTS, type Part } from "../data";
import { GroupsPart } from "./GroupsPart";
import { SuggestionsPart } from "./SuggestionsPart";

/**
 * "Modération › Identités" (`/moderation/identity`; no drawing: built like the other moderator
 * pages). The proposal's graph-based identity resolution, decided by people: the suggested links
 * (shared photos, numbers and store links read in a claimant's evidence) wait here; a moderator
 * confirms or refuses each, finds a group, reads it with its numbers in full, links two
 * identifiers or removes a link, always with a written reason (kept in the group's history and
 * the audit log). The part, the opened suggestion and the opened group live in the address
 * (`?part=`, `?id=`, `?cluster=`).
 */
export function IdentityScreen() {
  const t = useTranslations("modIdentity");
  const url = useUrlParams();
  const part = partOf(url.get("part") ?? (url.get("cluster") ? "groups" : null));
  const queue = useLoad("suggestions", (signal) => listSuggestions({ limit: 100 }, signal));
  const [round, setRound] = useState(0);
  const refresh = useCallback(() => {
    queue.reload();
    setRound((n) => n + 1);
  }, [queue]);
  const subs = PARTS.map((id) => ({
    id,
    label: t(`parts.${id}`),
    count: id === "suggestions" ? queue.data?.total : undefined,
  }));
  return (
    <ModerationFrame
      section="identity"
      subs={subs}
      sub={part}
      onSub={(id) =>
        url.set({ part: id === "suggestions" ? null : (id as Part), id: null, cluster: null })
      }
      counts={queue.data ? { identity: queue.data.total } : undefined}
      refresh={{
        onRefresh: refresh,
        busy: queue.loading && !!queue.data,
        testId: "identity-refresh",
      }}
      help={{
        testId: "identity-help",
        notes: (
          <>
            <p className="m-0">{t("help.where")}</p>
            <p className="m-0">{t("help.never")}</p>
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
      <div data-testid="mod-identity" data-part={part}>
        {part === "suggestions" ? <SuggestionsPart queue={queue} /> : <GroupsPart round={round} />}
      </div>
    </ModerationFrame>
  );
}
