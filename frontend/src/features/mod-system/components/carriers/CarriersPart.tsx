"use client";

import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import { Button, EmptyState, Icon, Kbd, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { useFormatter } from "@/i18n";

import { listCarriers, publicCarriers, readAudit, saveCarrier, type Carrier } from "../../api";
import { matchesQuery, representativesFromAudit, stepId } from "../../data";
import { ErrorLine, FilterChip, ListSkeleton, useErrorText } from "../common";
import { useKeys, useLoad, useQueryState } from "../hooks";
import { KBD_ON_RED, ListRow, PickHint, SearchField, ShortcutBar, SplitView } from "../layout";
import { CarrierEditor } from "./CarrierEditor";
import { ActiveChip } from "../lists/parts";

const STATUS = ["all", "active", "inactive"] as const;
type Status = (typeof STATUS)[number];
const NEW = "new";

/**
 * Transporteurs: the delivery companies (all, inactive ones too), each with its public facts, its
 * representatives and its history; a new one with N, "active" with A. `?id=<code>`.
 */
export function CarriersPart() {
  const t = useTranslations("modSystem.carriers");
  const lists = useTranslations("modSystem.lists");
  const errorText = useErrorText();
  const format = useFormatter();
  const q = useQueryState();
  const openId = q.get("id");
  const carriers = useLoad(listCarriers, "carriers");
  const facts = useLoad(publicCarriers, "carrier-facts");
  const [logRound, setLogRound] = useState(0);
  const log = useLoad(
    (signal) => readAudit({ action: "carrier.", limit: 200 }, signal),
    "carrier-log",
  );
  const bumpLog = () => {
    log.reload();
    setLogRound((n) => n + 1);
  };
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [cursor, setCursor] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const all = useMemo(() => carriers.data ?? [], [carriers.data]);
  const factsOf = (code: string) => facts.data?.find((f) => f.code === code) ?? null;
  const shown = all
    .filter((c) => status === "all" || (status === "active") === c.active)
    .filter(
      (c) =>
        !search ||
        matchesQuery(c.code, search) ||
        c.name.toLowerCase().includes(search.toLowerCase()),
    );
  const ids = shown.map((c) => c.code);
  const open = (id: string | null) => {
    setCursor(id);
    q.set({ id });
  };
  const replace = (saved: Carrier) =>
    carriers.setData((prev) => {
      const list = prev ?? [];
      return list.some((c) => c.code === saved.code)
        ? list.map((c) => (c.code === saved.code ? saved : c))
        : [...list, saved].sort((a, b) => a.code.localeCompare(b.code));
    });

  const toggleActive = async () => {
    const c = all.find((x) => x.code === openId);
    if (!c) return;
    try {
      const saved = await saveCarrier(c.code, { active: !c.active });
      replace(saved);
      bumpLog();
      toast.success(
        saved.active
          ? t("nowActive", { name: saved.name })
          : t("nowInactive", { name: saved.name }),
      );
      refreshModCounts();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  useKeys({
    j: () => setCursor((c) => stepId(ids, c ?? openId, 1)),
    k: () => setCursor((c) => stepId(ids, c ?? openId, -1)),
    Enter: () => (cursor ? open(cursor) : undefined),
    "/": () => searchRef.current?.focus(),
    n: () => open(NEW),
    a: openId && openId !== NEW ? () => void toggleActive() : undefined,
  });

  if (carriers.error && !carriers.data) return <ErrorLine error={carriers.error} />;
  const opened = openId === NEW ? null : (all.find((c) => c.code === openId) ?? undefined);

  return (
    <div className="flex flex-col gap-3" data-testid="system-carriers">
      <div className="flex flex-wrap items-center gap-2">
        {STATUS.map((s) => (
          <FilterChip
            key={s}
            active={status === s}
            onClick={() => setStatus(s)}
            count={
              s === "all" ? all.length : all.filter((c) => (s === "active") === c.active).length
            }
          >
            {lists(`status.${s}`)}
          </FilterChip>
        ))}
        <span className="flex-1" />
        <Button size="sm" onClick={() => open(NEW)} data-testid="carriers-new">
          <Icon name="plus" size={14} />
          {t("new")}
          <Kbd className={KBD_ON_RED}>N</Kbd>
        </Button>
      </div>
      <SplitView
        opened={!!openId}
        onBack={() => open(null)}
        listWidth="w300"
        testId="carriers-split"
        list={
          <>
            <div className="border-b border-line2 p-2.5">
              <SearchField
                ref={searchRef}
                value={search}
                onChange={setSearch}
                placeholder={t("search")}
                testId="carriers-search"
              />
            </div>
            <div
              className="max-h-[70vh] min-h-[320px] flex-1 overflow-y-auto"
              data-testid="carriers-list"
            >
              {carriers.status === "loading" && !carriers.data ? <ListSkeleton /> : null}
              {carriers.data && shown.length === 0 ? (
                <div className="p-4">
                  <EmptyState size="sm" title={t("empty")} as="p" />
                </div>
              ) : null}
              {shown.map((c) => {
                const f = factsOf(c.code);
                return (
                  <ListRow
                    key={c.code}
                    active={c.code === openId}
                    cursor={c.code === cursor}
                    onClick={() => open(c.code)}
                    dimmed={!c.active}
                    testId="carrier-row"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-panel2">
                      <Icon name="truck" size={15} className="text-muted" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <strong className="truncate text-[13.5px]">{c.name}</strong>
                        <span className="flex-1" />
                        {c.active ? null : <ActiveChip active={false} />}
                      </span>
                      <Mono className="block truncate text-[11px] text-faint">{c.code}</Mono>
                      {f ? (
                        <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
                          {t("rowFacts", {
                            orders: f.stats.orders,
                            rate:
                              f.stats.delivered_rate == null
                                ? "—"
                                : format.number(f.stats.delivered_rate, { style: "percent" }),
                            claims: f.claims.reviewed_total + f.claims.under_review,
                          })}
                        </span>
                      ) : null}
                    </span>
                  </ListRow>
                );
              })}
            </div>
            <ShortcutBar part="carriers" />
          </>
        }
        detail={
          openId && opened !== undefined ? (
            <CarrierEditor
              key={opened ? `${opened.code}:${JSON.stringify(opened)}` : NEW}
              carrier={opened}
              codes={all.map((c) => c.code)}
              facts={opened ? factsOf(opened.code) : null}
              reps={opened ? representativesFromAudit(log.data ?? [], opened.code) : []}
              onSaved={(saved) => {
                replace(saved);
                bumpLog();
                open(saved.code);
              }}
              onRepsChanged={bumpLog}
              logVersion={logRound}
            />
          ) : (
            <PickHint text={t("pick")} />
          )
        }
      />
    </div>
  );
}
