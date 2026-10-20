"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { Icon } from "@/components/ui";
import { shortId } from "@/lib/ids";
import { cn } from "@/lib/utils";

import type { Cluster, Edge, Member } from "../api";
import { known, EDGE_STATUSES, memberIcon, memberTitle } from "../data";
import {
  EDGE_DASH,
  edgeColor,
  GRAPH_BOX,
  GRAPH_MAX_NODES,
  type GraphBox,
  graphOf,
  layout,
  NODE_R,
  nodeShape,
  type Point,
  reasonsShown,
  shortLabel,
} from "../graph";
import { useCodeWords } from "./words";

export type GraphSelection = { kind: "node" | "edge"; id: string } | null;

export function ClusterGraph({
  cluster,
  box = GRAPH_BOX,
  maxNodes = GRAPH_MAX_NODES,
  selected = null,
  onSelect,
  highlight,
  compact = false,
  testId = "cluster-graph",
}: {
  cluster: Pick<Cluster, "members" | "neighbours" | "edges">;
  box?: GraphBox;
  maxNodes?: number;
  selected?: GraphSelection;
  onSelect?: (s: GraphSelection) => void;
  highlight?: string;
  compact?: boolean;
  testId?: string;
}) {
  const t = useTranslations("modIdentity.graph");
  const statuses = useTranslations("modIdentity.statuses");
  const words = useCodeWords();
  const data = useMemo(() => graphOf(cluster, { maxNodes }), [cluster, maxNodes]);
  const points = useMemo(
    () =>
      layout(
        data.nodes.map((n) => n.member.id),
        data.edges,
        box,
      ),
    [data, box],
  );
  const byId = new Map(data.nodes.map((n) => [n.member.id, n]));
  const name = (id: string) => {
    const m = byId.get(id)?.member;
    return m ? memberTitle(m) : shortId(id);
  };
  const statusWord = (s: string) => {
    const k = known(EDGE_STATUSES, s);
    return k ? statuses(k) : s;
  };
  const press = (s: GraphSelection) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect?.(s);
    }
  };
  const reasons = reasonsShown(data.edges);
  const r = compact ? NODE_R * 0.8 : NODE_R;

  return (
    <figure className="m-0 flex flex-col gap-2" data-testid={testId}>
      <div dir="ltr" className="overflow-clip rounded-lg border border-line2 bg-input">
        <svg
          viewBox={`0 0 ${box.width} ${box.height}`}
          className="block h-auto w-full"
          role="group"
          aria-label={t("aria", { nodes: data.nodes.length, links: data.edges.length })}
          onClick={(e) => {
            if (e.target === e.currentTarget) onSelect?.(null);
          }}
        >
          {data.edges.map((e) => {
            const a = points.get(e.a);
            const b = points.get(e.b);
            if (!a || !b) return null;
            const on = selected?.kind === "edge" && selected.id === e.id;
            const label = t("edgeAria", {
              a: name(e.a),
              b: name(e.b),
              reason: words.reason(e.reason),
              status: statusWord(e.status),
            });
            return (
              <g key={e.id} data-testid="graph-edge" data-status={e.status}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={edgeColor(e.reason)}
                  strokeWidth={on ? 4 : 2.25}
                  strokeDasharray={EDGE_DASH[e.status]}
                  strokeLinecap="round"
                  opacity={e.status === "removed" ? 0.5 : 1}
                />
                {onSelect ? (
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="transparent"
                    strokeWidth={14}
                    className="cursor-pointer outline-none focus-visible:stroke-(--ring)"
                    role="button"
                    tabIndex={0}
                    aria-label={label}
                    aria-pressed={on}
                    onClick={() => onSelect({ kind: "edge", id: e.id })}
                    onKeyDown={press({ kind: "edge", id: e.id })}
                  >
                    <title>{label}</title>
                  </line>
                ) : (
                  <title>{label}</title>
                )}
              </g>
            );
          })}
          {data.nodes.map(({ member, inside }) => {
            const p = points.get(member.id);
            if (!p) return null;
            const on = selected?.kind === "node" && selected.id === member.id;
            const label = t(inside ? "nodeAria" : "nodeOutside", {
              type: words.type(member.type),
              name: memberTitle(member),
            });
            return (
              <g
                key={member.id}
                data-testid="graph-node"
                data-inside={inside ? "true" : "false"}
                className={cn(onSelect && "cursor-pointer outline-none")}
                role={onSelect ? "button" : undefined}
                tabIndex={onSelect ? 0 : undefined}
                aria-label={onSelect ? label : undefined}
                aria-pressed={onSelect ? on : undefined}
                onClick={onSelect ? () => onSelect({ kind: "node", id: member.id }) : undefined}
                onKeyDown={onSelect ? press({ kind: "node", id: member.id }) : undefined}
              >
                <title>{label}</title>
                {member.id === highlight ? (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={r + 6}
                    fill="none"
                    stroke="var(--red)"
                    strokeWidth={2}
                  />
                ) : null}
                <NodeShape member={member} at={p} r={r} inside={inside} selected={on} />
                <Icon
                  name={memberIcon(member.type)}
                  size={Math.round(r * 0.95)}
                  x={p.x - Math.round(r * 0.95) / 2}
                  y={p.y - Math.round(r * 0.95) / 2}
                  className={inside ? "text-text" : "text-muted"}
                />
                <text
                  x={p.x}
                  y={p.y + r + 13}
                  textAnchor="middle"
                  fontSize={compact ? 9.5 : 10.5}
                  fill={inside ? "var(--text-soft)" : "var(--muted)"}
                  stroke="var(--input)"
                  strokeWidth={4}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  className="font-mono"
                >
                  {shortLabel(memberTitle(member), compact ? 14 : 20)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
        {reasons.map((reason) => (
          <span key={reason} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-0.5 w-4 rounded-full"
              style={{ background: edgeColor(reason) }}
            />
            {words.reason(reason)}
          </span>
        ))}
        {data.edges.some((e) => e.status === "suggested") ? (
          <span>{t("legendSuggested")}</span>
        ) : null}
        {data.nodes.some((n) => !n.inside) ? <span>{t("legendOutside")}</span> : null}
        {highlight ? <span>{t("legendTarget")}</span> : null}
        {data.hidden > 0 ? (
          <span className="text-warn-text" data-testid="graph-capped">
            {t("capped", { shown: data.nodes.length, total: data.total })}
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}

function NodeShape({
  member,
  at,
  r,
  inside,
  selected,
}: {
  member: Member;
  at: Point;
  r: number;
  inside: boolean;
  selected: boolean;
}) {
  const common = {
    fill: inside ? "var(--panel2)" : "var(--input)",
    stroke: selected ? "var(--text)" : inside ? "var(--line-hi)" : "var(--faint)",
    strokeWidth: selected ? 2.5 : 1.5,
    strokeDasharray: inside ? undefined : "3 3",
  };
  const shape = nodeShape(member.type);
  if (shape === "square")
    return <rect x={at.x - r} y={at.y - r} width={2 * r} height={2 * r} rx={5} {...common} />;
  if (shape === "diamond")
    return (
      <polygon
        points={`${at.x},${at.y - r * 1.15} ${at.x + r * 1.15},${at.y} ${at.x},${at.y + r * 1.15} ${at.x - r * 1.15},${at.y}`}
        {...common}
      />
    );
  return <circle cx={at.x} cy={at.y} r={r} {...common} />;
}

export function edgeById(cluster: Pick<Cluster, "edges">, id: string): Edge | undefined {
  return cluster.edges.find((e) => e.id === id);
}
