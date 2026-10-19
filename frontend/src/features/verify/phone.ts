import type { PhoneLookup, SideFacts } from "@/lib/api";

export type PhoneFocus = "number" | "buyer" | "agent";

export function phoneFocus(
  result: Pick<PhoneLookup, "buyer_report" | "delivery_agent_report">,
): PhoneFocus {
  const buyer = result.buyer_report;
  const agent = result.delivery_agent_report;
  if (!buyer && !agent) return "number";
  if (agent && agent.total > 0 && !(buyer && buyer.total > 0)) return "agent";
  return buyer ? "buyer" : "agent";
}

export function sideHasReports(side: SideFacts): boolean {
  return side.reviewed_total + side.under_review + side.under_final_review > 0;
}

export function rowFacts(item: { status: string; outcome: string | null; replied: boolean }): {
  state: { kind: "outcome" | "status"; code: string };
  replied: boolean | null;
} {
  const state = item.outcome
    ? { kind: "outcome" as const, code: item.outcome }
    : { kind: "status" as const, code: item.status };
  const implied =
    item.status === "unanswered" || item.status === "disputed" || item.outcome === "unanswered";
  return { state, replied: implied ? null : item.replied };
}
