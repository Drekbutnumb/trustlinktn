"use client";

import { useTranslations } from "next-intl";

import { Button, Icon } from "@/components/ui";
import { ModerationFrame } from "@/features/shell";

import { listOwnership, listPendingTiers } from "../api";
import { PARTS, partOf, type Part } from "../data";
import { OwnershipPart } from "./OwnershipPart";
import { SnapshotsPart } from "./SnapshotsPart";
import { TiersPart } from "./TiersPart";
import { useLoad, useUrlParams } from "../kit/hooks";

/**
 * "Modération › Boutiques" (no drawing: built like "Ma boutique" and Messages so it belongs): the
 * store ownership proofs to decide, the top tiers waiting for a moderator, the store pages the
 * automation opens now. The part and the opened case live in the URL (`?part=`, `?id=`).
 */
export function ModStoresScreen() {
  const t = useTranslations("modStores");
  const url = useUrlParams();
  const part = partOf(url.get("part"));
  // Both queues load once for the page: their counts sit on the part buttons.
  const ownership = useLoad("ownership", (signal) => listOwnership(signal));
  const tiers = useLoad("tiers", (signal) => listPendingTiers(signal));
  const subs = PARTS.map((id) => ({
    id,
    label: t(`parts.${id}`),
    count:
      id === "ownership" ? ownership.data?.length : id === "tiers" ? tiers.data?.length : undefined,
  }));
  const reload = () => {
    ownership.reload();
    tiers.reload();
  };
  return (
    <ModerationFrame
      section="stores"
      subs={subs}
      sub={part}
      onSub={(id) => url.set({ part: id === "ownership" ? null : (id as Part), id: null })}
      actions={
        <Button variant="subtle" size="sm" onClick={reload} data-testid="mod-refresh">
          <Icon name="refresh" size={14} />
          {t("refresh")}
        </Button>
      }
    >
      <div data-testid="mod-stores" data-part={part}>
        {part === "ownership" ? <OwnershipPart queue={ownership} /> : null}
        {part === "tiers" ? <TiersPart queue={tiers} /> : null}
        {part === "snapshots" ? <SnapshotsPart ownership={ownership} /> : null}
      </div>
    </ModerationFrame>
  );
}
