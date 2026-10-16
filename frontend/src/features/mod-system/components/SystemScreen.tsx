"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { ModerationFrame } from "@/features/shell";
import { useMe } from "@/lib/api";

import { getStats, listSettings } from "../api";
import { isAdmin, PARTS, partOf, READ_ONLY_PARTS, shortcutsFor, type PartId } from "../data";
import { AuditPart } from "./audit/AuditPart";
import { CarriersPart } from "./carriers/CarriersPart";
import { PublicCarriers } from "./carriers/PublicCarriers";
import { refreshAll, useLoad, useQueryState } from "./hooks";
import { JobsPart } from "./jobs/JobsPart";
import { ListsPart } from "./lists/ListsPart";
import { ReadOnlyLists } from "./lists/ReadOnlyLists";
import { SettingsPart } from "./settings/SettingsPart";
import { ToolsPart } from "./tools/ToolsPart";

/**
 * Moderation › Système (`/moderation/system?part=…`): where the platform is changed without code —
 * every setting, the lookup lists, the delivery companies and their representatives, the background
 * jobs, the audit log, the tools. Administrators only; a moderator gets the two parts they can
 * read (the lists and the carriers, from the public reference) and "Lecture seule" on the job line,
 * nothing else: no tab with nothing behind it.
 */
export function SystemScreen() {
  const t = useTranslations("modSystem");
  const tk = useTranslations("modSystem.keys");
  const q = useQueryState();
  const { me } = useMe();
  const admin = isAdmin(me?.role);
  const parts: readonly PartId[] = admin ? PARTS : READ_ONLY_PARTS;
  const asked = partOf(q.get("part"));
  const part = parts.includes(asked) ? asked : (parts[0] ?? "lists");
  // The numbers of the sub-tabs and the tab (administrators: what changed, what fails).
  const settings = useLoad(listSettings, "settings-count", admin);
  const stats = useLoad(getStats, "stats-count", admin);
  const subs = parts.map((id) => ({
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
  const queues = stats.data?.queues;

  return (
    <ModerationFrame
      section="system"
      subs={subs}
      sub={part}
      onSub={choose}
      counts={queues ? { system: queues.jobs_failing + queues.evidence_failed } : undefined}
      refresh={{ onRefresh: refreshAll, testId: "system-refresh" }}
      help={{
        testId: "system-help",
        notes: me && !admin ? <p className="m-0">{t("lists.readOnly")}</p> : undefined,
        groups: [
          {
            title: t(`parts.${part}`),
            keys: shortcutsFor(part).map((s) => ({
              keys: s.keys.map((k) => (k === "Enter" ? "↵" : k)),
              label: tk(s.action),
            })),
          },
        ],
      }}
      intro={
        me && !admin ? (
          <span
            className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line-hi px-2.5 text-[12px] font-semibold text-text"
            title={t("lists.readOnly")}
            data-testid="system-readonly"
          >
            <Icon name="padlock" size={12} />
            {t("common.readOnlyChip")}
          </span>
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
  if (!admin) return part === "carriers" ? <PublicCarriers /> : <ReadOnlyLists />;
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
