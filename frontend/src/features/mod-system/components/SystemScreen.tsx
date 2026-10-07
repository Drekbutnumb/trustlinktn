"use client";

import { useTranslations } from "next-intl";

import { Chip, Icon } from "@/components/ui";
import { ModerationFrame } from "@/features/shell";
import { useMe } from "@/lib/api";

import { getStats, listSettings } from "../api";
import { isAdmin, PARTS, partOf, READ_ONLY_PARTS, type PartId } from "../data";
import { AuditPart } from "./audit/AuditPart";
import { CarriersPart } from "./carriers/CarriersPart";
import { PublicCarriers } from "./carriers/PublicCarriers";
import { Denied } from "./common";
import { useLoad, useQueryState } from "./hooks";
import { JobsPart } from "./jobs/JobsPart";
import { ListsPart } from "./lists/ListsPart";
import { ReadOnlyLists } from "./lists/ReadOnlyLists";
import { SettingsPart } from "./settings/SettingsPart";
import { ToolsPart } from "./tools/ToolsPart";

/**
 * Moderation › Système (`/moderation/system?part=…`): where the platform is changed without code —
 * every setting, the lookup lists, the delivery companies and their representatives, the background
 * jobs, the audit log, the tools. Administrators only; a moderator reads the lists and the carriers
 * and sees one line elsewhere.
 */
export function SystemScreen() {
  const t = useTranslations("modSystem");
  const q = useQueryState();
  const part = partOf(q.get("part"));
  const { me } = useMe();
  const admin = isAdmin(me?.role);
  // The numbers of the job line (administrators: what changed, what fails).
  const settings = useLoad(listSettings, "settings-count", admin);
  const stats = useLoad(getStats, "stats-count", admin);
  const subs = PARTS.map((id) => ({
    id,
    label: t(`parts.${id}`),
    count:
      id === "settings"
        ? settings.data?.filter((s) => s.overridden).length
        : id === "jobs"
          ? stats.data?.queues.jobs_failing
          : undefined,
  }));
  const choose = (id: string) =>
    q.set({
      part: id,
      id: null,
      list: null,
      state: null,
      area: null,
      actor: null,
      action: null,
      target: null,
    });

  return (
    <ModerationFrame
      section="system"
      subs={subs}
      sub={part}
      onSub={choose}
      actions={
        me && !admin ? (
          <Chip variant="neutral" size="md" data-testid="system-readonly">
            <Icon name="padlock" size={13} />
            {t("common.readOnlyChip")}
          </Chip>
        ) : null
      }
    >
      <div data-testid="system" data-part={part}>
        {me ? (
          <Part
            part={part}
            admin={admin}
            onPart={(p, extra) => q.set({ part: p, id: null, ...extra })}
          />
        ) : null}
      </div>
    </ModerationFrame>
  );
}

function Part({
  part,
  admin,
  onPart,
}: {
  part: PartId;
  admin: boolean;
  onPart: (part: PartId, extra?: Record<string, string | null>) => void;
}) {
  if (!admin) {
    if (!READ_ONLY_PARTS.includes(part)) return <Denied />;
    return part === "lists" ? <ReadOnlyLists /> : <PublicCarriers />;
  }
  switch (part) {
    case "settings":
      return <SettingsPart />;
    case "lists":
      return <ListsPart />;
    case "carriers":
      return <CarriersPart />;
    case "jobs":
      return <JobsPart />;
    case "audit":
      return <AuditPart />;
    default:
      return <ToolsPart onOpenJobs={(state) => onPart("jobs", { state })} />;
  }
}
