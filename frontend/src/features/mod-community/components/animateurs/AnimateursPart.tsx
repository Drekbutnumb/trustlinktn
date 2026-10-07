"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Chip, Icon, Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";

import {
  COMMUNITY_FILTERS,
  communityFilter,
  matches,
  moveKey,
  NAME_KEY,
  NAV_SHORTCUTS,
  type CommunityFilter,
} from "../../data";
import { useCommunities, useShortcuts } from "../../hooks";
import {
  ErrorLine,
  FilterChips,
  ListSearch,
  PickOne,
  SectionLabel,
  ShortcutLegend,
  SplitView,
} from "../kit";
import { CommunityPanel } from "./CommunityPanel";

/**
 * The communities (public list, archived ones too) and, for the one opened, its animateurs with
 * their history: name one by nickname, take one off, archive or open the community again (admin).
 */
export function AnimateursPart({
  openId,
  onOpen,
  reloadKey,
}: {
  openId: string | null;
  onOpen: (id: string | null) => void;
  reloadKey: number;
}) {
  const t = useTranslations("modCommunity.animateurs");
  const communities = useCommunities(reloadKey);
  const [filter, setFilter] = useState<CommunityFilter>("all");
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const all = communities.data ?? [];
  const rows = all.filter(
    (c) =>
      communityFilter(c, filter) &&
      matches(q, c.name, c.slug, c.category, ...(c.animateurs ?? []).map((a) => a.nickname)),
  );
  const keys = rows.map((c) => c.id);
  const focused = cursor && keys.includes(cursor) ? cursor : openId;
  const current = all.find((c) => c.id === openId) ?? null;

  useShortcuts({
    j: () => setCursor(moveKey(keys, focused, 1)),
    k: () => setCursor(moveKey(keys, focused, -1)),
    Enter: focused ? () => onOpen(focused) : undefined,
    "/": () => search.current?.focus(),
    Escape: openId ? () => onOpen(null) : undefined,
  });

  return (
    <div className="flex flex-col gap-3" data-testid="modc-animateurs">
      <div className={cn("flex flex-wrap items-center gap-3", openId && "max-[900px]:hidden")}>
        <FilterChips
          items={COMMUNITY_FILTERS}
          value={filter}
          onChange={setFilter}
          label={(v) => t(`filter.${v}`)}
          count={(v) => (communities.data ? all.filter((c) => communityFilter(c, v)).length : null)}
          aria={t("filterAria")}
          testId="modc-cfilter"
        />
        <span className="flex-1" />
        <span className="text-[12.5px] text-muted">{t("adminNote")}</span>
      </div>
      <SplitView
        testId="modc-csplit"
        open={!!openId}
        list={
          <>
            <div className="flex flex-col gap-2 border-b border-line2 p-3">
              <ListSearch ref={search} value={q} onChange={setQ} placeholder={t("search")} />
              <SectionLabel
                trailing={
                  <span className="font-mono text-[10.5px] text-faint">{t("byMembers")}</span>
                }
              >
                {t("listTitle", { n: rows.length })}
              </SectionLabel>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto" data-testid="modc-clist">
              {!communities.data && !communities.error ? (
                <div className="flex flex-col gap-2 p-3">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-[58px] rounded-md" />
                  ))}
                </div>
              ) : null}
              {communities.error && !communities.data ? (
                <div className="p-3">
                  <ErrorLine error={communities.error} onRetry={communities.reload} />
                </div>
              ) : null}
              {communities.data && rows.length === 0 ? (
                <p className="m-0 px-4 py-8 text-center text-[13px] text-muted">{t("noMatch")}</p>
              ) : null}
              <ul className="m-0 list-none p-0">
                {rows.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-current={c.id === openId ? "true" : undefined}
                      onClick={() => {
                        setCursor(c.id);
                        onOpen(c.id);
                      }}
                      className={cn(
                        "relative flex w-full items-center gap-2.5 border-0 border-b border-line2 bg-transparent px-3.5 py-2.5 text-start text-text",
                        c.id === openId ? "bg-panel2" : "hover:bg-panel2/60",
                        c.id === focused &&
                          c.id !== openId &&
                          "outline outline-1 -outline-offset-1 outline-line-hi",
                        c.archived && "opacity-70",
                      )}
                      data-testid="modc-crow"
                    >
                      {c.id === openId ? (
                        <span
                          aria-hidden
                          className="absolute inset-y-0 start-0 w-[3px] bg-(--tint)"
                        />
                      ) : null}
                      <span className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-input text-muted">
                        <Icon name={c.archived ? "padlock" : "bubbles"} size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <strong className="truncate text-[13.5px]">{c.name}</strong>
                          {c.archived ? <Chip variant="neutral">{t("archived")}</Chip> : null}
                        </span>
                        <span className="block truncate font-mono text-[10.5px] text-faint">
                          {c.slug} · {t("counts", { m: c.member_count, p: c.post_count })}
                        </span>
                      </span>
                      <span
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-muted"
                        title={t("animateursN", { n: c.animateurs?.length ?? 0 })}
                      >
                        <Icon name="userCheck" size={12} />
                        {c.animateurs?.length ?? 0}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <ShortcutLegend
              items={[
                ...NAV_SHORTCUTS.map((s) => ({ keys: s.keys, label: t(`keys.${s.id}`) })),
                { keys: [NAME_KEY.toUpperCase()], label: t("keys.name") },
                { keys: ["X"], label: t("keys.archive") },
              ]}
            />
          </>
        }
        detail={
          current ? (
            <CommunityPanel
              key={current.id}
              community={current}
              onChanged={(row) => (row ? communities.replace(row) : communities.reload())}
              onBack={() => onOpen(null)}
            />
          ) : (
            <PickOne title={t("pick.title")} text={t("pick.text")} />
          )
        }
      />
    </div>
  );
}
