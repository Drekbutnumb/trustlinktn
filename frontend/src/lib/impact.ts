import type { components } from "@/lib/api";

export type Impact = components["schemas"]["ImpactOut"];
export type ImpactOutcomeRow = components["schemas"]["ImpactOutcomeRowOut"];

export const IMPACT_GROUPS = [
  "answers",
  "fastTrack",
  "publicPath",
  "appeals",
  "abuse",
  "lookups",
] as const;
export type ImpactGroup = (typeof IMPACT_GROUPS)[number];

type Pick = (i: Impact) => number | null | undefined;

export interface ImpactTile {
  group: ImpactGroup;
  key: string;
  value: Pick;
  of?: Pick;
  unit?: "hours";
}

export const IMPACT_TILES: readonly ImpactTile[] = [
  { group: "answers", key: "asked", value: (i) => i.answers.asked },
  {
    group: "answers",
    key: "answered",
    value: (i) => i.answers.answered,
    of: (i) => i.answers.asked,
  },
  {
    group: "answers",
    key: "answeredInTime",
    value: (i) => i.answers.answered_in_time,
    of: (i) => i.answers.asked,
  },
  { group: "answers", key: "medianHours", value: (i) => i.answers.median_hours, unit: "hours" },
  { group: "fastTrack", key: "fastTracked", value: (i) => i.fast_track.fast_tracked },
  {
    group: "fastTrack",
    key: "confirmed",
    value: (i) => i.fast_track.confirmed,
    of: (i) => i.fast_track.fast_tracked,
  },
  {
    group: "fastTrack",
    key: "pulledBack",
    value: (i) => i.fast_track.pulled_back,
    of: (i) => i.fast_track.fast_tracked,
  },
  { group: "fastTrack", key: "waiting", value: (i) => i.fast_track.waiting },
  { group: "publicPath", key: "published", value: (i) => i.public_path.published_unverified },
  {
    group: "publicPath",
    key: "thenVerified",
    value: (i) => i.public_path.then_verified,
    of: (i) => i.public_path.published_unverified,
  },
  {
    group: "publicPath",
    key: "pulledBack",
    value: (i) => i.public_path.pulled_back,
    of: (i) => i.public_path.published_unverified,
  },
  { group: "publicPath", key: "stillUnverified", value: (i) => i.public_path.still_unverified },
  { group: "appeals", key: "filed", value: (i) => i.appeals.filed },
  { group: "appeals", key: "decided", value: (i) => i.appeals.decided },
  {
    group: "appeals",
    key: "overturned",
    value: (i) => i.appeals.overturned,
    of: (i) => i.appeals.decided,
  },
  {
    group: "appeals",
    key: "upheld",
    value: (i) => i.appeals.upheld,
    of: (i) => i.appeals.decided,
  },
  { group: "abuse", key: "labelWords", value: (i) => i.abuse.label_words_refused },
  { group: "abuse", key: "numbers", value: (i) => i.abuse.numbers_refused },
  { group: "abuse", key: "inMessages", value: (i) => i.abuse.refused_in_messages },
  { group: "abuse", key: "reusedFiles", value: (i) => i.abuse.reused_files },
  { group: "abuse", key: "editSigns", value: (i) => i.abuse.edit_signs },
  { group: "abuse", key: "strikes", value: (i) => i.abuse.strikes },
  { group: "abuse", key: "restrictions", value: (i) => i.abuse.strike_restrictions },
  { group: "abuse", key: "lookalikes", value: (i) => i.abuse.lookalike_checks },
  { group: "abuse", key: "payFirst", value: (i) => i.abuse.pay_first_warnings },
  { group: "lookups", key: "storeLookups", value: (i) => i.lookups.store_lookups },
  { group: "lookups", key: "orders", value: (i) => i.lookups.orders },
  {
    group: "lookups",
    key: "checkedBefore",
    value: (i) => i.lookups.checked_before,
    of: (i) => i.lookups.orders,
  },
];

export const IMPACT_OUTCOMES = ["resolved", "unanswered", "contested", "dismissed"] as const;
export type ImpactOutcome = (typeof IMPACT_OUTCOMES)[number];

export const IMPACT_DAY_RANGES = [30, 90, 365, 0] as const;
export type ImpactDayRange = (typeof IMPACT_DAY_RANGES)[number];

export function tilesOf(group: ImpactGroup): ImpactTile[] {
  return IMPACT_TILES.filter((t) => t.group === group);
}

export function shareOf(value: number | null | undefined, of: number | null | undefined) {
  if (value == null || of == null || of <= 0) return null;
  return Math.round((value / of) * 100);
}

export type Shown =
  { kind: "value"; n: number } | { kind: "hidden"; min: number } | { kind: "none" };

export function shownValue(
  value: number | null | undefined,
  min: number | null | undefined,
): Shown {
  if (value != null) return { kind: "value", n: value };
  if (min != null) return { kind: "hidden", min };
  return { kind: "none" };
}
