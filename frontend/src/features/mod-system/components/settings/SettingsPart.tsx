"use client";

import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import { EmptyState, Icon, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import { listSettings, type Setting } from "../../api";
import {
  AREA_IDS,
  areaCounts,
  compactValue,
  groupSettings,
  stepId,
  unitOf,
  valueKind,
  type AreaId,
} from "../../data";
import { Ago, ErrorLine, FilterChip, ListSkeleton } from "../common";
import { useKeys, useLoad, useQueryState } from "../hooks";
import { ListRow, PickHint, SearchField, ShortcutBar, SplitView } from "../layout";
import { SettingEditor } from "./SettingEditor";

/**
 * Réglages: every setting of the platform, editable without code. Areas as chips (with how many
 * and how many changed), a search over the keys, the list grouped by prefix; the opened one
 * (`?id=<key>`) on the right with the right input, its default and its history.
 */
export function SettingsPart() {
  const t = useTranslations("modSystem.settings");
  const q = useQueryState();
  const load = useLoad(listSettings, "settings");
  const [search, setSearch] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const all = useMemo(() => load.data ?? [], [load.data]);
  const areaParam = q.get("area");
  const area = (AREA_IDS as readonly string[]).includes(areaParam ?? "")
    ? (areaParam as AreaId)
    : null;
  const groups = useMemo(
    () => groupSettings(all, search, onlyChanged, area),
    [all, search, onlyChanged, area],
  );
  const ids = groups.flatMap((g) => g.items.map((s) => s.key));
  const openId = q.get("id");
  const opened = all.find((s) => s.key === openId) ?? null;
  const changedCount = all.filter((s) => s.overridden).length;
  const areas = areaCounts(all);
  const open = (key: string | null) => {
    setCursor(key);
    q.set({ id: key });
  };

  useKeys({
    j: () => setCursor((c) => stepId(ids, c ?? openId, 1)),
    k: () => setCursor((c) => stepId(ids, c ?? openId, -1)),
    Enter: () => (cursor ? open(cursor) : undefined),
    "/": () => searchRef.current?.focus(),
  });

  if (load.error && !load.data) return <ErrorLine error={load.error} />;

  return (
    <div className="flex flex-col gap-3" data-testid="system-settings">
      <div className="flex flex-wrap items-center gap-2" data-testid="settings-areas">
        <FilterChip active={!area} onClick={() => q.set({ area: null })} count={all.length}>
          {t("allAreas")}
        </FilterChip>
        {areas.map((a) => (
          <FilterChip
            key={a.area}
            active={area === a.area}
            onClick={() => q.set({ area: a.area })}
            count={a.total}
            testId={`settings-area-${a.area}`}
          >
            {t(`areas.${a.area}`)}
            {a.changed ? (
              <span
                aria-label={t("changedIn", { n: a.changed })}
                className="size-1.5 rounded-full bg-warn-text"
              />
            ) : null}
          </FilterChip>
        ))}
      </div>

      <SplitView
        opened={!!opened}
        onBack={() => open(null)}
        testId="settings-split"
        list={
          <>
            <div className="flex items-center gap-2 border-b border-line2 p-2.5">
              <SearchField
                ref={searchRef}
                value={search}
                onChange={setSearch}
                placeholder={t("search")}
                testId="settings-search"
              />
              <FilterChip
                active={onlyChanged}
                onClick={() => setOnlyChanged((v) => !v)}
                count={changedCount}
                tone="warn"
                testId="settings-changed-only"
              >
                {t("changedOnly")}
              </FilterChip>
            </div>
            <div
              className="max-h-[70vh] min-h-[320px] flex-1 overflow-y-auto"
              data-testid="settings-list"
            >
              {load.status === "loading" && !load.data ? <ListSkeleton rows={8} /> : null}
              {load.data && groups.length === 0 ? (
                <div className="p-4">
                  <EmptyState size="sm" title={t("empty")} text={t("emptyText")} as="p" />
                </div>
              ) : null}
              {groups.map((g) => (
                <section key={g.group} aria-label={g.group}>
                  <p className="sticky top-0 z-[1] m-0 flex items-center gap-2 border-b border-line2 bg-panel px-3.5 py-1.5 font-mono text-[10px] tracking-[0.14em] text-faint uppercase">
                    {g.group}
                    <span className="text-muted">{g.items.length}</span>
                  </p>
                  {g.items.map((s) => (
                    <SettingRow
                      key={s.key}
                      setting={s}
                      active={s.key === openId}
                      cursor={s.key === cursor}
                      onOpen={() => open(s.key)}
                    />
                  ))}
                </section>
              ))}
            </div>
            <ShortcutBar part="settings" />
          </>
        }
        detail={
          opened ? (
            <SettingEditor
              key={`${opened.key}:${opened.updated_at ?? "default"}:${String(opened.overridden)}`}
              setting={opened}
              onSettings={(next) => load.setData(next)}
            />
          ) : (
            <PickHint text={t("pick")} />
          )
        }
      />
    </div>
  );
}

function SettingRow({
  setting,
  active,
  cursor,
  onOpen,
}: {
  setting: Setting;
  active: boolean;
  cursor: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("modSystem.settings");
  const kind = valueKind(setting.default, setting.key);
  const unit = kind === "int" || kind === "float" ? unitOf(setting.key) : null;
  return (
    <ListRow active={active} cursor={cursor} onClick={onOpen} testId="setting-row">
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <Mono className="truncate text-[12.5px] font-bold text-text">{setting.key}</Mono>
          {setting.overridden ? (
            <span
              aria-label={t("changed")}
              title={t("changed")}
              className="size-[7px] shrink-0 rounded-full bg-warn-text"
            />
          ) : null}
          <span className="flex-1" />
          {setting.updated_at ? <Ago at={setting.updated_at} /> : null}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted">
          <Icon name={KIND_ICON[kind]} size={12} className="shrink-0 text-faint" />
          <Preview value={setting.value} kind={kind} />
          {unit ? <span className="text-faint">{t(`units.${unit}`)}</span> : null}
        </span>
      </span>
    </ListRow>
  );
}

const KIND_ICON = {
  bool: "check",
  int: "hour",
  float: "hour",
  text: "pencil",
  words: "list",
  numbers: "list",
  map: "sliders",
  table: "sliders",
  json: "clipboard",
} as const;

function Preview({ value, kind }: { value: unknown; kind: ReturnType<typeof valueKind> }) {
  const t = useTranslations("modSystem.settings");
  if (kind === "bool")
    return (
      <strong className={cn("font-bold", value === true ? "text-green" : "text-muted")}>
        {value === true ? t("on") : t("off")}
      </strong>
    );
  if (kind === "words" && Array.isArray(value))
    return <span>{t("wordsCount", { n: value.length })}</span>;
  return <Mono className="min-w-0 truncate text-[12px] text-text">{compactValue(value, 44)}</Mono>;
}
