export type Filter = "all" | "due" | "open" | "done" | "drafts";
export type Tab = "all" | "filed" | "about" | "followed";

export const TILES = [
  { key: "toAnswer", filter: "due", count: "to_answer", hot: true },
  { key: "open", filter: "open", count: "open", hot: false },
  { key: "finished", filter: "done", count: "finished", hot: false },
  { key: "drafts", filter: "drafts", count: "drafts", hot: false },
] as const satisfies readonly {
  key: string;
  filter: Exclude<Filter, "all">;
  count: string;
  hot: boolean;
}[];

export function nextFilter(current: Filter, picked: Exclude<Filter, "all">): Filter {
  return current === picked ? "all" : picked;
}

export const OPEN_STATUSES: ReadonlySet<string> = new Set([
  "submitted",
  "awaiting_response",
  "disputed",
]);

export function groupOf(status: string, todo: boolean): "due" | "open" | "done" {
  if (todo) return "due";
  return OPEN_STATUSES.has(status) ? "open" : "done";
}

export function groupCounts(rows: readonly { status: string; todo: boolean }[]): {
  to_answer: number;
  open: number;
  finished: number;
} {
  const out = { to_answer: 0, open: 0, finished: 0 };
  for (const r of rows) {
    const g = groupOf(r.status, r.todo);
    if (g === "due") out.to_answer += 1;
    else if (g === "open") out.open += 1;
    else out.finished += 1;
  }
  return out;
}

export function showsGroup(filter: Filter, group: "due" | "open" | "done"): boolean {
  return filter === "all" || filter === group;
}

export function matches(needle: string, ...fields: (string | null | undefined)[]): boolean {
  const q = needle.trim().toLowerCase();
  return !q || fields.some((f) => (f ?? "").toLowerCase().includes(q));
}

export interface DraftData {
  about?: string;
  title?: string;
  text?: string;
  incidentDate?: string;
  targetInput?: string;
}

export type DraftCheckKey = "target" | "story" | "date" | "photo";

export interface DraftCheck {
  key: DraftCheckKey;
  ok: boolean;
}

const TITLE_MIN = 8;
const TEXT_MIN = 30;

export function draftChecks(
  data: DraftData,
  photos: number,
  minPhotos: number,
  today: string,
): DraftCheck[] {
  const str = (v: unknown): string => (typeof v === "string" ? v : "");
  const date = str(data.incidentDate);
  return [
    { key: "target", ok: str(data.targetInput).trim().length > 0 },
    {
      key: "story",
      ok: str(data.title).trim().length >= TITLE_MIN && str(data.text).trim().length >= TEXT_MIN,
    },
    { key: "date", ok: !!date && date <= today },
    { key: "photo", ok: photos >= Math.max(1, minPhotos) },
  ];
}

export function draftAbout(data: DraftData): "store" | "number" | "company" | "buyer" {
  const about = data.about;
  return about === "number" || about === "company" || about === "buyer" ? about : "store";
}

export interface DetailLike {
  status: string;
  viewer_role: string;
  outcome?: string | null;
  open_resolution?: { proposed_role: string; outcome: string; can_answer: boolean } | null;
  more_evidence_request?: unknown | null;
  turn: {
    state: string;
    holder: string | null;
    deadline: string | null;
    can_write: boolean;
    late_reply: boolean;
  };
}

export type NextKey =
  | "resolved"
  | "decided"
  | "removed"
  | "deal"
  | "dealMine"
  | "proof"
  | "late"
  | "yourAnswer"
  | "yourAnswerOpen"
  | "yourReply"
  | "yourReplyOpen"
  | "review"
  | "limit"
  | "unanswered"
  | "awaitOther"
  | "waiting";

export interface NextStep {
  key: NextKey;
  tone: "yours" | "waiting" | "ending";
  until: string | null;
  outcome: string | null;
  cta: "reply" | "answer" | "proof" | null;
  deal: boolean;
}

const ENDED: Record<string, NextKey> = {
  resolved_by_agreement: "resolved",
  closed_by_moderation: "decided",
  removed_by_moderation: "removed",
};

export function nextStepOf(d: DetailLike): NextStep {
  const step = (s: Partial<NextStep> & Pick<NextStep, "key" | "tone">): NextStep => ({
    until: null,
    outcome: null,
    cta: null,
    deal: false,
    ...s,
  });
  const ended = ENDED[d.status];
  if (ended) return step({ key: ended, tone: "ending", outcome: d.outcome ?? null });
  const res = d.open_resolution;
  if (res?.can_answer)
    return step({ key: "deal", tone: "yours", outcome: res.outcome, deal: true });
  if (res && res.proposed_role === d.viewer_role)
    return step({ key: "dealMine", tone: "waiting", outcome: res.outcome });
  const turn = d.turn;
  if (d.status === "submitted" && d.more_evidence_request && turn.can_write)
    return step({ key: "proof", tone: "yours", cta: "proof" });
  if (turn.can_write) {
    if (turn.late_reply) return step({ key: "late", tone: "yours", cta: "answer" });
    const answer = d.viewer_role === "respondent";
    const key: NextKey = answer
      ? turn.deadline
        ? "yourAnswer"
        : "yourAnswerOpen"
      : turn.deadline
        ? "yourReply"
        : "yourReplyOpen";
    return step({ key, tone: "yours", until: turn.deadline, cta: answer ? "answer" : "reply" });
  }
  if (d.status === "submitted" || turn.state === "in_review")
    return step({ key: "review", tone: "waiting" });
  if (turn.state === "limit_reached") return step({ key: "limit", tone: "waiting" });
  if (d.status === "unanswered") return step({ key: "unanswered", tone: "waiting" });
  if (turn.holder && turn.holder !== d.viewer_role && turn.deadline)
    return step({ key: "awaitOther", tone: "waiting", until: turn.deadline });
  return step({ key: "waiting", tone: "waiting" });
}

export const FOLLOWED_STATUSES: readonly string[] = [
  "awaiting_response",
  "disputed",
  "unanswered",
  "resolved_by_agreement",
  "closed_by_moderation",
];

export interface FollowedLike {
  published_at: string;
  outcome: { code: string; at: string | null } | null;
  claimant: { kind: string };
  respondent: { kind: string };
  claimant_side: { entries: number; proofs: number; last_at: string | null };
  respondent_side: { entries: number; proofs: number; last_at: string | null };
}

export interface FollowedEvent {
  at: string;
  key: "outcome" | "respondent" | "claimant" | "published";
  who: string;
  entries: number;
  proofs: number;
  outcome: string | null;
}

export function followedEvents(d: FollowedLike, limit = 3): FollowedEvent[] {
  const out: FollowedEvent[] = [];
  const base = { entries: 0, proofs: 0, outcome: null, who: "" };
  if (d.outcome?.at)
    out.push({ ...base, at: d.outcome.at, key: "outcome", outcome: d.outcome.code });
  if (d.respondent_side.last_at && d.respondent_side.entries > 0)
    out.push({
      ...base,
      at: d.respondent_side.last_at,
      key: "respondent",
      who: d.respondent.kind,
      entries: d.respondent_side.entries,
      proofs: d.respondent_side.proofs,
    });
  if (d.claimant_side.last_at)
    out.push({
      ...base,
      at: d.claimant_side.last_at,
      key: "claimant",
      who: d.claimant.kind,
      entries: d.claimant_side.entries,
      proofs: d.claimant_side.proofs,
    });
  out.push({ ...base, at: d.published_at, key: "published" });
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, limit);
}

export type EmptyKey =
  | "newAccount"
  | "query"
  | "drafts"
  | "about"
  | "aboutStore"
  | "followed"
  | "filed"
  | "due"
  | "other";

export function emptyOf(s: {
  nothingYet: boolean;
  query: string;
  filter: Filter;
  tab: Tab;
  tabHasAny: boolean;
  store: boolean;
}): EmptyKey {
  if (s.nothingYet && !s.query.trim()) return "newAccount";
  if (s.query.trim()) return "query";
  if (s.filter === "drafts") return "drafts";
  if (!s.tabHasAny) {
    if (s.tab === "about") return s.store ? "aboutStore" : "about";
    if (s.tab === "followed") return "followed";
    if (s.tab === "filed") return "filed";
  }
  if (s.filter === "due") return "due";
  return "other";
}
