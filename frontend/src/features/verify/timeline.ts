import type { components } from "@/lib/api/schema";

type TimelineEvent = components["schemas"]["LookupTimelineEventOut"];

const STORY: readonly TimelineEvent["kind"][] = [
  "first_seen",
  "owner_verified",
  "name_change",
  "first_report",
  "first_public_dispute",
  "resolved",
  "decided",
];

export function timelineInOrder<T extends Pick<TimelineEvent, "kind" | "at">>(
  events: readonly T[],
): T[] {
  const month = (iso: string) => iso.slice(0, 7);
  const rank = (kind: string) => {
    const i = (STORY as readonly string[]).indexOf(kind);
    return i === -1 ? STORY.length : i;
  };
  return events
    .map((e, i) => ({ e, i }))
    .sort(
      (a, b) =>
        month(a.e.at).localeCompare(month(b.e.at)) ||
        rank(a.e.kind) - rank(b.e.kind) ||
        a.e.at.localeCompare(b.e.at) ||
        a.i - b.i,
    )
    .map(({ e }) => e);
}
