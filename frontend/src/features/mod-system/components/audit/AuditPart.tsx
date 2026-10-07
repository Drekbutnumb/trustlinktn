"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import {
  Button,
  EmptyState,
  Icon,
  Kbd,
  LoadMore,
  Mono,
  useCursorPagination,
} from "@/components/ui";
import { useMe } from "@/lib/api";
import { cn } from "@/lib/utils";

import { readAudit, type AuditRow } from "../../api";
import {
  actionIcon,
  AUDIT_PAGE,
  AUDIT_PREFIXES,
  auditCursor,
  shortId,
  stepId,
  UUID_PATTERN,
} from "../../data";
import { Ago, ErrorLine, FilterChip, ListSkeleton } from "../common";
import { useAccountNames, useKeys, useQueryState } from "../hooks";
import { ListRow, PickHint, ShortcutBar, SplitView } from "../layout";
import { AuditDetail } from "./AuditDetail";

/**
 * Journal: the audit log, newest first. Filters (who: an account id or "me"; what: an action
 * prefix, ready ones as chips; on what: a target id) live in the address so a link opens the same
 * view; pages load by cursor (the time of the last row). The opened row (`?id=`) on the right.
 */
export function AuditPart() {
  const t = useTranslations("modSystem.audit");
  const q = useQueryState();
  const { me } = useMe();
  const actor = q.get("actor") ?? "";
  const action = q.get("action") ?? "";
  const target = q.get("target") ?? "";
  const openId = q.get("id");
  const [cursor, setCursor] = useState<string | null>(null);
  const actionRef = useRef<HTMLInputElement>(null);
  const actorOk = !actor || UUID_PATTERN.test(actor);

  const list = useCursorPagination<AuditRow>(
    async (before, signal) => {
      const items = await readAudit(
        {
          actor_id: actorOk ? actor : null,
          action,
          target_id: target,
          before,
          limit: AUDIT_PAGE,
        },
        signal,
      );
      return { items, next_cursor: auditCursor(items, AUDIT_PAGE) };
    },
    { key: `${actorOk ? actor : ""}|${action}|${target}` },
  );
  const items = list.items;
  const names = useAccountNames(items.map((r) => r.actor_id));
  const ids = items.map((r) => r.id);
  const opened = items.find((r) => r.id === openId) ?? null;
  const filtered = !!(actor || action || target);

  const open = (id: string | null) => {
    setCursor(id);
    q.set({ id });
  };
  const filter = (patch: { actor?: string; action?: string; target?: string }) => {
    setCursor(null);
    q.set({ ...patch, id: null });
  };

  useKeys({
    j: () => setCursor((c) => stepId(ids, c ?? openId, 1)),
    k: () => setCursor((c) => stepId(ids, c ?? openId, -1)),
    Enter: () => (cursor ? open(cursor) : undefined),
    "/": () => actionRef.current?.focus(),
    u: () => void list.reload(),
  });

  return (
    <div className="flex flex-col gap-3" data-testid="system-audit">
      <div className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <FilterInput
            label={t("filters.action")}
            placeholder={t("filters.actionPh")}
            value={action}
            onCommit={(v) => filter({ action: v })}
            inputRef={actionRef}
            testId="audit-action"
          />
          <FilterInput
            label={t("filters.actor")}
            placeholder={t("filters.actorPh")}
            value={actor}
            onCommit={(v) => filter({ actor: v })}
            invalid={!actorOk}
            testId="audit-actor"
          />
          <FilterInput
            label={t("filters.target")}
            placeholder={t("filters.targetPh")}
            value={target}
            onCommit={(v) => filter({ target: v })}
            testId="audit-target"
          />
          {me?.id ? (
            <FilterChip
              active={actor === me.id}
              onClick={() => filter({ actor: actor === me.id ? "" : me.id })}
            >
              {t("filters.mine")}
            </FilterChip>
          ) : null}
          {filtered ? (
            <Button
              size="sm"
              variant="subtle"
              onClick={() => filter({ actor: "", action: "", target: "" })}
            >
              {t("filters.clear")}
            </Button>
          ) : null}
          <span className="flex-1" />
          <Button
            size="sm"
            variant="outline"
            onClick={() => void list.reload()}
            data-testid="audit-refresh"
          >
            <Icon name="refresh" size={14} />
            {t("refresh")}
            <Kbd className="ms-1 max-sm:hidden">U</Kbd>
          </Button>
        </div>
        <div
          className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto"
          data-testid="audit-prefixes"
        >
          {AUDIT_PREFIXES.map((p) => (
            <FilterChip
              key={p}
              active={action === p}
              onClick={() => filter({ action: action === p ? "" : p })}
            >
              <Icon name={actionIcon(p)} size={12} />
              <Mono className="text-[11.5px]">{p}</Mono>
            </FilterChip>
          ))}
        </div>
        {!actorOk ? (
          <p className="m-0 text-[12px] text-red-text">{t("filters.actorInvalid")}</p>
        ) : null}
      </div>

      {list.error && list.status === "error" ? <ErrorLine error={list.error} /> : null}

      <SplitView
        opened={!!opened}
        onBack={() => open(null)}
        listWidth="w380"
        testId="audit-split"
        list={
          <>
            <div
              className="max-h-[72vh] min-h-[360px] flex-1 overflow-y-auto"
              data-testid="audit-list"
            >
              {list.loading ? <ListSkeleton rows={8} /> : null}
              {list.status === "ready" && items.length === 0 ? (
                <div className="p-4">
                  <EmptyState size="sm" title={filtered ? t("emptyFiltered") : t("empty")} as="p" />
                </div>
              ) : null}
              {items.map((r) => (
                <ListRow
                  key={r.id}
                  active={r.id === openId}
                  cursor={r.id === cursor}
                  onClick={() => open(r.id)}
                  testId="audit-row"
                >
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border border-line bg-panel2">
                    <Icon name={actionIcon(r.action)} size={13} className="text-muted" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <Mono className="truncate text-[12.5px] font-bold text-text">{r.action}</Mono>
                      <span className="flex-1" />
                      <Ago at={r.created_at} />
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted">
                      <span className={cn(!r.actor_id && "italic")}>
                        {r.actor_id ? (names[r.actor_id] ?? shortId(r.actor_id)) : t("system")}
                      </span>
                      <span aria-hidden>→</span>
                      <Mono className="text-[11px]">
                        {r.target_type}:{shortId(r.target_id)}
                      </Mono>
                    </span>
                  </span>
                </ListRow>
              ))}
              {items.length ? (
                <div className="p-3">
                  <LoadMore
                    pagination={list}
                    label={t("more")}
                    loadingLabel={t("loading")}
                    endLabel={t("end")}
                    errorLabel={t("moreError")}
                    retryLabel={t("retry")}
                  />
                </div>
              ) : null}
            </div>
            <ShortcutBar part="audit" />
          </>
        }
        detail={
          opened ? (
            <AuditDetail
              key={opened.id}
              row={opened}
              actorName={opened.actor_id ? (names[opened.actor_id] ?? null) : null}
              onFilter={filter}
              onOpenSystem={(query) => q.set(query)}
            />
          ) : (
            <PickHint text={t("pick")} />
          )
        }
      />
    </div>
  );
}

/** A filter typed then applied with Enter (or when the field is left). */
function FilterInput({
  label,
  placeholder,
  value,
  onCommit,
  invalid,
  inputRef,
  testId,
}: {
  label: string;
  placeholder: string;
  value: string;
  onCommit: (v: string) => void;
  invalid?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  testId?: string;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    // The address changed (a chip, "same actor"…): show what is applied.
    setSeen(value);
    setText(value);
  }
  return (
    <label className="flex h-9 min-w-[180px] flex-1 items-center gap-2 rounded-md border border-line bg-input px-2.5 focus-within:border-line-hi sm:max-w-[260px]">
      <span className="font-mono text-[10px] tracking-[0.1em] whitespace-nowrap text-muted uppercase">
        {label}
      </span>
      <input
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onCommit(text.trim());
          if (e.key === "Escape") setText(value);
        }}
        onBlur={() => text.trim() !== value && onCommit(text.trim())}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        dir="ltr"
        className={cn(
          "min-w-0 flex-1 border-0 bg-transparent font-mono text-[12px] text-text outline-none placeholder:font-sans placeholder:text-faint",
          invalid && "text-red-text",
        )}
        data-testid={testId}
      />
    </label>
  );
}
