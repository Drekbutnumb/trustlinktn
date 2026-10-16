/**
 * What a number's report leads with, and how one row of a private report reads (pure, tested in
 * `__tests__/phone.test.ts`). A verified store checking a number reads the buyer report (or, for a
 * delivery agent's number, the agent report): that report's tier is the headline, never the
 * "reported by buyers" side of the same number, which is about the number as a seller.
 */
import type { PhoneLookup, SideFacts } from "@/lib/api";

/** Which report the page leads with: the number as a seller, as a buyer, as a delivery agent. */
export type PhoneFocus = "number" | "buyer" | "agent";

export function phoneFocus(
  result: Pick<PhoneLookup, "buyer_report" | "delivery_agent_report">,
): PhoneFocus {
  const buyer = result.buyer_report;
  const agent = result.delivery_agent_report;
  if (!buyer && !agent) return "number";
  // An agent's number: its agent report, not an empty buyer report.
  if (agent && agent.total > 0 && !(buyer && buyer.total > 0)) return "agent";
  return buyer ? "buyer" : "agent";
}

/** Anything filed about the number as a seller (reviewed, or still under review). */
export function sideHasReports(side: SideFacts): boolean {
  return side.reviewed_total + side.under_review + side.under_final_review > 0;
}

/**
 * One reviewed claim of a private report, said once: its outcome when there is one (it is the
 * last fact), else its status; whether the other side answered only when the state does not
 * already say it ("sans réponse", "les deux parties ont répondu").
 */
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
