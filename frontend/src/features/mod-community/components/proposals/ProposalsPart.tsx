"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Icon, LoadMore, Skeleton, useCursorPagination } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { listProposals } from "../../api";
import {
  AGE_THRESHOLDS,
  matches,
  moveKey,
  NAV_SHORTCUTS,
  nextAfter,
  PROPOSAL_DECISIONS,
  PROPOSAL_STATUSES,
  type Proposal,
  type ProposalStatus,
} from "../../data";
import { useCommunities, useNow, useShortcuts } from "../../hooks";
import {
  Age,
  ErrorLine,
  FilterChips,
  ListSearch,
  PickOne,
  SectionLabel,
  ShortcutLegend,
  SplitView,
} from "../kit";
import { ProposalCase } from "./ProposalCase";

/**
 * Community proposals (admin only): pending ones oldest first with their age, the history newest
 * first. Accepting creates the community; either way the member is told the written reason.
 */
export function ProposalsPart({
  openId,
  onOpen,
  onCommunity,
  reloadKey,
}: {
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** Open a community in the animateurs part. */
  onCommunity: (communityId: string) => void;
  reloadKey: number;
}) {
  const t = useTranslations("modCommunity.proposals");
  const now = useNow();
  const [status, setStatus] = useState<ProposalStatus>("pending");
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const communities = useCommunities(reloadKey);
  const list = useCursorPagination<Proposal>((c, signal) => listProposals(status, c, signal), {
    key: `${status}|${reloadKey}`,
  });
  const rows = list.items.filter((p) =>
    matches(q, p.name, p.description, p.reason, p.proposer.display_name),
  );
  const keys = rows.map((p) => p.id);
  const focused = cursor && keys.includes(cursor) ? cursor : openId;
  const current = list.items.find((p) => p.id === openId) ?? null;
  const denied = list.error instanceof ApiError && list.error.status === 403;

  useShortcuts(
    {
      j: () => setCursor(moveKey(keys, focused, 1)),
      k: () => setCursor(moveKey(keys, focused, -1)),
      Enter: focused ? () => onOpen(focused) : undefined,
      "/": () => search.current?.focus(),
      Escape: openId ? () => onOpen(null) : undefined,
    },
    !denied,
  );

  if (denied) return <ErrorLine error={list.error} adminOnly testId="modc-proposals-denied" />;

  const decided = () => {
    const next = status === "pending" ? nextAfter(keys, openId) : openId;
    void list.reload();
    communities.reload();
    setCursor(null);
    onOpen(next);
  };

  return (
    <div className="flex flex-col gap-3" data-testid="modc-proposals">
      <div className={cn("flex flex-wrap items-center gap-3", openId && "max-[900px]:hidden")}>
        <FilterChips
          items={PROPOSAL_STATUSES}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setCursor(null);
          }}
          label={(v) => t(`status.${v}`)}
          count={(v) =>
            v === status && list.status === "ready" && !list.hasMore ? list.items.length : null
          }
          aria={t("statusAria")}
          testId="modc-pstatus"
        />
        <span className="flex-1" />
        <span className="text-[12.5px] text-muted">{t("adminNote")}</span>
      </div>
      <SplitView
        testId="modc-psplit"
        open={!!openId}
        list={
          <>
            <div className="flex flex-col gap-2 border-b border-line2 p-3">
              <ListSearch ref={search} value={q} onChange={setQ} placeholder={t("search")} />
              <SectionLabel
                trailing={
                  <span className="font-mono text-[10.5px] text-faint">
                    {status === "pending" ? t("oldestFirst") : t("latestFirst")}
                  </span>
                }
              >
                {t("listTitle", { n: rows.length })}
              </SectionLabel>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto" data-testid="modc-plist">
              {list.status === "loading" && !list.items.length ? (
                <div className="flex flex-col gap-2 p-3">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-[72px] rounded-md" />
                  ))}
                </div>
              ) : null}
              {list.error && !list.items.length ? (
                <div className="p-3">
                  <ErrorLine error={list.error} adminOnly onRetry={() => void list.reload()} />
                </div>
              ) : null}
              {list.status === "ready" && rows.length === 0 ? (
                <p
                  className="m-0 px-4 py-8 text-center text-[13px] text-muted"
                  data-testid="modc-pempty"
                >
                  {q ? t("noMatch") : t(`empty.${status}`)}
                </p>
              ) : null}
              <ul className="m-0 list-none p-0">
                {rows.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      aria-current={p.id === openId ? "true" : undefined}
                      onClick={() => {
                        setCursor(p.id);
                        onOpen(p.id);
                      }}
                      className={cn(
                        "relative flex w-full items-start gap-2.5 border-0 border-b border-line2 bg-transparent px-3.5 py-3 text-start text-text",
                        p.id === openId ? "bg-panel2" : "hover:bg-panel2/60",
                        p.id === focused &&
                          p.id !== openId &&
                          "outline outline-1 -outline-offset-1 outline-line-hi",
                      )}
                      data-testid="modc-prow"
                    >
                      {p.id === openId ? (
                        <span
                          aria-hidden
                          className="absolute inset-y-0 start-0 w-[3px] bg-(--tint)"
                        />
                      ) : null}
                      <span className="grid size-8 shrink-0 place-items-center rounded-tile border border-line bg-input text-muted">
                        <Icon
                          name={
                            p.status === "accepted"
                              ? "check"
                              : p.status === "refused"
                                ? "close"
                                : "plus"
                          }
                          size={15}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <strong className="truncate text-[13.5px]">{p.name}</strong>
                          <span className="flex-1" />
                          <Age
                            since={p.status === "pending" ? p.created_at : p.decided_at}
                            now={now}
                            limits={p.status === "pending" ? AGE_THRESHOLDS.proposals : undefined}
                          />
                        </span>
                        <span className="block truncate text-[12px] text-muted">
                          {p.description}
                        </span>
                        <span className="mt-1 block font-mono text-[10px] tracking-[0.08em] text-faint uppercase">
                          @{p.proposer.display_name} · {t(`status.${p.status}`)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {list.items.length ? (
                <div className="p-3">
                  <LoadMore
                    pagination={list}
                    label={t("more")}
                    loadingLabel={t("loading")}
                    errorLabel={t("moreFailed")}
                    retryLabel={t("retry")}
                  />
                </div>
              ) : null}
            </div>
            <ShortcutLegend
              items={[
                ...NAV_SHORTCUTS.map((s) => ({ keys: s.keys, label: t(`keys.${s.id}`) })),
                ...PROPOSAL_DECISIONS.map((d) => ({
                  keys: [d.key.toUpperCase()],
                  label: t(`decisions.${d.id}.label`),
                })),
              ]}
            />
          </>
        }
        detail={
          current ? (
            <ProposalCase
              key={current.id}
              proposal={current}
              communities={communities.data ?? []}
              now={now}
              onDecided={decided}
              onBack={() => onOpen(null)}
              onCommunity={onCommunity}
            />
          ) : openId && list.status === "ready" ? (
            <PickOne title={t("notHere.title")} text={t("notHere.text")} />
          ) : (
            <PickOne title={t("pick.title")} text={t("pick.text")} />
          )
        }
      />
    </div>
  );
}
