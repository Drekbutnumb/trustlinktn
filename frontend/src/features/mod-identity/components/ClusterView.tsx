"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, Icon, SegmentedSwitch, toast } from "@/components/ui";
import {
  ActionBar,
  CaseCard,
  CopyId,
  DecisionDialog,
  FullDate,
  SectionHead,
  shortId,
} from "@/features/mod-stores";
import { refreshModCounts } from "@/features/staff-console";
import { Link, useFormatter } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { decideEdge, type Cluster, type Edge, type HistoryRow, type Member } from "../api";
import {
  CLAIM_STATUSES,
  edgeGroups,
  groupHref,
  groupsChange,
  known,
  leavesGroup,
  memberTitle,
  membersById,
  READY_REASONS,
  REASON_LIMITS,
} from "../data";
import { ClusterGraph, edgeById, type GraphSelection } from "./ClusterGraph";
import { LinkDialog } from "./LinkDialog";
import { EdgeStatusChip, MemberCard, ReasonChip } from "./parts";
import { useCodeWords, useErrorText } from "./words";

type EdgeDialog = { kind: "confirm" | "reject" | "remove"; edge: Edge; n: number; open: boolean };

export function ClusterView({
  cluster,
  onChanged,
  onBack,
}: {
  cluster: Cluster;
  onChanged: (clusterIds: string[]) => void;
  onBack: () => void;
}) {
  const t = useTranslations("modIdentity");
  const errorText = useErrorText();
  const [dialog, setDialog] = useState<EdgeDialog | null>(null);
  const [linking, setLinking] = useState<{ n: number; open: boolean }>({ n: 0, open: false });
  const byId = membersById(cluster);
  const inside = new Set(cluster.members.map((m) => m.id));
  const groups = edgeGroups(cluster.edges);
  const nameOf = (id: string) => {
    const m = byId.get(id);
    return m ? memberTitle(m) : shortId(id);
  };
  const ask = (kind: EdgeDialog["kind"], edge: Edge) =>
    setDialog((d) => ({ kind, edge, n: (d?.n ?? 0) + 1, open: true }));
  const [view, setView] = useState<"graph" | "list">("graph");
  const [sel, setSel] = useState<GraphSelection>(null);
  const selNode = sel?.kind === "node" ? byId.get(sel.id) : undefined;
  const selEdge = sel?.kind === "edge" ? edgeById(cluster, sel.id) : undefined;
  const removeButton = (e: Edge) => (
    <Button variant="outline" size="sm" onClick={() => ask("remove", e)} data-testid="edge-remove">
      {t("decisions.remove")}
    </Button>
  );
  const waitingButtons = (e: Edge) => (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => ask("reject", e)}
        data-testid="edge-reject"
      >
        {t("decisions.reject")}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => ask("confirm", e)}
        data-testid="edge-confirm"
      >
        {t("decisions.confirm")}
      </Button>
    </>
  );
  const actionsFor = (e: Edge) =>
    e.status === "active" ? removeButton : e.status === "suggested" ? waitingButtons : undefined;

  const v = dialog ? { a: nameOf(dialog.edge.a), b: nameOf(dialog.edge.b) } : { a: "", b: "" };
  const decide = async (text: string) => {
    if (!dialog) return;
    const done = await decideEdge(dialog.edge.id, dialog.kind, text);
    const parts = new Set(done.cluster_ids).size;
    toast.success(t(`done.${dialog.kind}`, v), {
      description:
        dialog.kind === "remove" && parts > 1 ? t("done.split", { n: parts }) : undefined,
    });
    refreshModCounts();
    onChanged(done.cluster_ids);
  };

  return (
    <>
      <CaseCard
        testId="cluster-view"
        onBack={onBack}
        backLabel={t("back")}
        head={
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 font-display text-[19px] leading-tight font-bold">
                {t("group.title", { id: shortId(cluster.id) })}
              </h2>
              <span className="flex-1" />
              <CopyId id={cluster.id} copyLabel={t("copyId")} copiedLabel={t("copied")} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
              <Chip variant="neutral">{t("group.members", { n: cluster.members.length })}</Chip>
              <Chip variant="neutral">{t("group.links", { n: groups.live.length })}</Chip>
              {groups.waiting.length ? (
                <Chip variant="warn">{t("group.waiting", { n: groups.waiting.length })}</Chip>
              ) : null}
              <Chip variant="neutral">{t("group.claims", { n: cluster.claims_total })}</Chip>
            </div>
            <p className="m-0 flex items-center gap-1.5 text-[12px] text-faint">
              <Icon name="eye" size={13} />
              {t("group.logged")}
            </p>
          </>
        }
        footer={
          <ActionBar>
            <Button
              variant="primary"
              onClick={() => setLinking((l) => ({ n: l.n + 1, open: true }))}
              data-testid="link-open"
            >
              <Icon name="chain" size={15} />
              {t("decisions.link")}
            </Button>
          </ActionBar>
        }
      >
        <SegmentedSwitch
          size="sm"
          aria-label={t("graph.viewAria")}
          options={[
            { value: "graph", label: t("graph.view.graph") },
            { value: "list", label: t("graph.view.list") },
          ]}
          value={view}
          onValueChange={(v) => {
            setView(v);
            setSel(null);
          }}
          className="self-start"
          data-testid="cluster-view-switch"
        />
        {view === "graph" ? (
          <section className="flex flex-col gap-2.5" data-testid="graph-part">
            <p className="m-0 text-[12.5px] text-muted">{t("graph.pick")}</p>
            <ClusterGraph cluster={cluster} selected={sel} onSelect={setSel} />
            {groups.removed.length ? (
              <p className="m-0 text-[12px] text-faint">{t("graph.removedInList")}</p>
            ) : null}
            {selNode || selEdge ? (
              <div className="flex flex-col gap-2" data-testid="graph-selection">
                <SectionHead
                  end={
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSel(null)}
                      aria-label={t("graph.clear")}
                    >
                      <Icon name="close" size={14} />
                    </Button>
                  }
                >
                  {t("graph.selection")}
                </SectionHead>
                {selNode ? (
                  <MemberCard
                    m={selNode}
                    full
                    current={inside.has(selNode.id)}
                    groupHref={groupHref(selNode.cluster_id)}
                  />
                ) : null}
                {selEdge ? (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    <EdgeRow
                      e={selEdge}
                      nameOf={nameOf}
                      byId={byId}
                      inside={inside}
                      actions={actionsFor(selEdge)}
                    />
                  </ul>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : (
          <>
            <section className="flex flex-col gap-2.5" aria-labelledby="members-head">
              <SectionHead id="members-head">{t("group.membersTitle")}</SectionHead>
              <div className="grid grid-cols-2 gap-3 max-[760px]:grid-cols-1" data-testid="members">
                {cluster.members.map((m) => (
                  <MemberCard key={m.id} m={m} full current />
                ))}
              </div>
            </section>

            <EdgeSection
              title={t("group.liveTitle")}
              empty={t("group.liveEmpty")}
              edges={groups.live}
              nameOf={nameOf}
              byId={byId}
              inside={inside}
              testId="live-links"
              actions={removeButton}
            />
            <EdgeSection
              title={t("group.waitingTitle")}
              empty={t("group.waitingEmpty")}
              edges={groups.waiting}
              nameOf={nameOf}
              byId={byId}
              inside={inside}
              testId="waiting-links"
              actions={waitingButtons}
            />
            {groups.removed.length ? (
              <EdgeSection
                title={t("group.removedTitle")}
                empty=""
                edges={groups.removed}
                nameOf={nameOf}
                byId={byId}
                inside={inside}
                testId="removed-links"
              />
            ) : null}
          </>
        )}
        <History rows={cluster.actions} />
        <Claims cluster={cluster} />
      </CaseCard>

      {dialog ? (
        <DecisionDialog
          key={dialog.n}
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => (d ? { ...d, open: o } : d))}
          title={t(`dialog.${dialog.kind}.title`, v)}
          effect={t(`dialog.${dialog.kind}.effect`, v)}
          confirmLabel={t(`decisions.${dialog.kind}`)}
          tone={dialog.kind === "confirm" ? "primary" : "neutral"}
          reason={{
            ready: READY_REASONS[dialog.kind].map((id) => ({
              id,
              text: t(`reasons.${dialog.kind}.${id}` as "reasons.confirm.sameNumber", v),
            })),
            limits: REASON_LIMITS,
            labels: {
              ready: t("reason.ready"),
              field: t("reason.field"),
              placeholder: t("reason.placeholder"),
              count: (n, max) => t("reason.count", { n, max }),
              tooShort: (min) => t("reason.tooShort", { min }),
              shownTo: t("reason.shownTo"),
            },
          }}
          cancelLabel={t("cancel")}
          closeLabel={t("close")}
          sendHint={t("reason.sendHint")}
          onConfirm={decide}
          errorText={errorText}
          testId="identity-dialog"
        />
      ) : null}
      <LinkDialog
        key={linking.n}
        open={linking.open}
        onOpenChange={(o) => setLinking((l) => ({ ...l, open: o }))}
        members={cluster.members}
        onLinked={(ids) => {
          refreshModCounts();
          onChanged(ids);
        }}
      />
    </>
  );
}

function EdgeSection({
  title,
  empty,
  edges,
  nameOf,
  byId,
  inside,
  actions,
  testId,
}: {
  title: string;
  empty: string;
  edges: Edge[];
  nameOf: (id: string) => string;
  byId: Map<string, Member>;
  inside: ReadonlySet<string>;
  actions?: (e: Edge) => React.ReactNode;
  testId: string;
}) {
  return (
    <section className="flex flex-col gap-2.5" data-testid={testId}>
      <SectionHead end={<span className="font-mono text-[10.5px] text-faint">{edges.length}</span>}>
        {title}
      </SectionHead>
      {edges.length === 0 ? <p className="m-0 text-[13px] text-muted">{empty}</p> : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {edges.map((e) => (
          <EdgeRow key={e.id} e={e} nameOf={nameOf} byId={byId} inside={inside} actions={actions} />
        ))}
      </ul>
    </section>
  );
}

function EdgeRow({
  e,
  nameOf,
  byId,
  inside,
  actions,
}: {
  e: Edge;
  nameOf: (id: string) => string;
  byId: Map<string, Member>;
  inside: ReadonlySet<string>;
  actions?: (e: Edge) => React.ReactNode;
}) {
  const t = useTranslations("modIdentity");
  const words = useCodeWords();
  const far = leavesGroup(e, inside) ? byId.get(inside.has(e.a) ? e.b : e.a) : undefined;
  return (
    <li
      className="flex flex-col gap-2 rounded-tile border border-line bg-input px-3.5 py-3"
      data-testid="edge-row"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <strong className="text-[13.5px]">{nameOf(e.a)}</strong>
        <Icon name="chain" size={13} className="text-muted" />
        <strong className="text-[13.5px]">{nameOf(e.b)}</strong>
        <span className="flex-1" />
        <EdgeStatusChip status={e.status} />
        <ReasonChip reason={e.reason} />
      </div>
      <p className="m-0 text-[12.5px] text-muted">
        {t("edge.made", { source: words.source(e.source_type) })} <FullDate at={e.created_at} />
        {e.created_by ? ` · ${e.created_by.nickname ?? t("member.noNickname")}` : null}
      </p>
      {e.confirmed_at ? (
        <p className="m-0 text-[12.5px] text-text-soft">
          {t("edge.confirmed", { who: e.confirmed_by?.nickname ?? t("system") })}{" "}
          <FullDate at={e.confirmed_at} /> — {e.confirm_reason}
        </p>
      ) : null}
      {e.removed_at ? (
        <p className="m-0 text-[12.5px] text-text-soft">
          {e.removed_from === "suggested" ? t("edge.refused") : t("edge.removed")}{" "}
          {e.removed_by?.nickname ?? t("system")} · <FullDate at={e.removed_at} />
          {e.removed_reason ? ` — ${e.removed_reason}` : null}
        </p>
      ) : null}
      {far || e.claim_id || actions ? (
        <div className="flex flex-wrap items-center gap-2">
          {far ? (
            <Link
              href={groupHref(far.cluster_id)}
              className="text-[12.5px] font-bold text-text underline-offset-2 hover:underline"
            >
              {t("edge.otherGroup", { n: far.cluster_size })}
            </Link>
          ) : null}
          {e.claim_id ? (
            <Link
              href={moderationHref("claims", e.claim_id)}
              className="text-[12.5px] font-bold text-text underline-offset-2 hover:underline"
            >
              {t("case.openClaim")}
            </Link>
          ) : null}
          <span className="flex-1" />
          {actions?.(e)}
        </div>
      ) : null}
    </li>
  );
}

function History({ rows }: { rows: HistoryRow[] }) {
  const t = useTranslations("modIdentity");
  const words = useCodeWords();
  return (
    <section className="flex flex-col gap-2.5" data-testid="history">
      <SectionHead>{t("group.historyTitle")}</SectionHead>
      {rows.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">{t("group.historyEmpty")}</p>
      ) : null}
      <ol className="m-0 flex list-none flex-col gap-0 border-s border-line2 p-0 ps-4">
        {rows.map((r) => {
          const change = groupsChange(r);
          return (
            <li key={r.id} className="relative pb-3 last:pb-0" data-testid="history-row">
              <span
                aria-hidden
                className="absolute -start-[21px] top-1.5 size-[7px] rounded-full bg-(--tint)"
              />
              <p className="m-0 flex flex-wrap items-center gap-x-2 text-[13px]">
                <strong>{words.action(r.action)}</strong>
                <span className="text-muted">
                  {r.actor?.nickname ?? (r.actor ? t("member.noNickname") : t("system"))}
                </span>
                <FullDate at={r.at} />
                {change.before || change.after ? (
                  <span className="font-mono text-[11px] text-faint">
                    {t("group.change", { before: change.before, after: change.after })}
                  </span>
                ) : null}
              </p>
              <p className="m-0 mt-0.5 text-[12.5px] leading-snug text-text-soft">{r.reason}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Claims({ cluster }: { cluster: Cluster }) {
  const t = useTranslations("modIdentity");
  const format = useFormatter();
  return (
    <section className="flex flex-col gap-2.5" data-testid="group-claims">
      <SectionHead
        end={<span className="font-mono text-[10.5px] text-faint">{cluster.claims_total}</span>}
      >
        {t("group.claimsTitle")}
      </SectionHead>
      {cluster.claims.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">{t("group.claimsEmpty")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {cluster.claims.map((c) => {
            const status = known(CLAIM_STATUSES, c.status);
            return (
              <li key={c.id}>
                <Link
                  href={moderationHref("claims", c.id)}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-text no-underline hover:bg-panel2"
                >
                  <Icon name="claims" size={14} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate">{c.title}</span>
                  <span className="shrink-0 text-[12px] text-muted">
                    {status ? t(`claimStatuses.${status}`) : c.status}
                  </span>
                  <time
                    className="shrink-0 font-mono text-[11px] text-faint"
                    dateTime={c.created_at}
                  >
                    {format.dateTime(new Date(c.created_at), { dateStyle: "medium" })}
                  </time>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
