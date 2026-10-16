// SYNCED FROM frontend/src/features/my-disputes/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * "Mes litiges" rules, pure (tested in `__tests__/rules.test.ts`): what each number filters, what a
 * draft still misses (the claim window's own checks, from what the draft keeps), what comes next in
 * a dispute for its reader, the last events of a followed public dispute, and which empty card to
 * show. Lists are data: a new tile or check is one item (its words under `myDisputes.*`).
 */

/** What the list shows: everything, one group, or the drafts (a number tile picks it). */
export type Filter = "all" | "due" | "open" | "done" | "drafts";
export type Tab = "all" | "filed" | "about" | "followed";

/** The four numbers (drawing disputes-desktop): each is a button that filters the list. */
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

/** A second click on the pressed number shows everything again. */
export function nextFilter(current: Filter, picked: Exclude<Filter, "all">): Filter {
  return current === picked ? "all" : picked;
}

/** A dispute still moving (the others are finished). */
export const OPEN_STATUSES: ReadonlySet<string> = new Set([
  "submitted",
  "awaiting_response",
  "disputed",
]);

/**
 * The group a dispute is listed in: "à vous" when something waits for the reader (the server's
 * to-do, a late answer included), else "en cours" while it moves, else "terminés". The numbers on
 * top count with this same rule, so a tile never disagrees with the list under it.
 */
export function groupOf(status: string, todo: boolean): "due" | "open" | "done" {
  if (todo) return "due";
  return OPEN_STATUSES.has(status) ? "open" : "done";
}

/** The three numbers of my own disputes (tiles "À vous", "En cours", "Terminés"). */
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

/** Whether a group of the list is shown under the filter. */
export function showsGroup(filter: Filter, group: "due" | "open" | "done"): boolean {
  return filter === "all" || filter === group;
}

/** The search: a store's (or company's) name, a title, a case number; case-insensitive. */
export function matches(needle: string, ...fields: (string | null | undefined)[]): boolean {
  const q = needle.trim().toLowerCase();
  return !q || fields.some((f) => (f ?? "").toLowerCase().includes(q));
}

// ---------- a draft: what is still missing ----------

/** What a draft keeps (the claim window's autosave). */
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

/** The claim window's thresholds (features/claim/rules.ts "Avant l'envoi"). */
const TITLE_MIN = 8;
const TEXT_MIN = 30;

/**
 * "CE QUI MANQUE ENCORE": the claim window's checks that a draft can answer by itself (who it is
 * about, a title and a story, the date, the photos); the window checks the rest when it reopens.
 */
export function draftChecks(
  data: DraftData,
  photos: number,
  minPhotos: number,
  today: string,
): DraftCheck[] {
  // a draft is saved JSON (the website or the phone wrote it): read only strings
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

/** Who the draft is about, for the check's words ("La boutique est indiquée"). */
export function draftAbout(data: DraftData): "store" | "number" | "company" | "buyer" {
  const about = data.about;
  return about === "number" || about === "company" || about === "buyer" ? about : "store";
}

// ---------- what comes next, for the reader of one dispute ----------

/** The part of `GET /claims/{id}` this needs. */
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
  /** yours: the reader acts (red); waiting: the other side or a moderator; ending: it is over. */
  tone: "yours" | "waiting" | "ending";
  until: string | null;
  /** The outcome code of an ending or of a proposal. */
  outcome: string | null;
  /** The button that opens the dispute on what to write (null: none). */
  cta: "reply" | "answer" | "proof" | null;
  /** Accepter / Refuser: a proposal waits for the reader. */
  deal: boolean;
}

const ENDED: Record<string, NextKey> = {
  resolved_by_agreement: "resolved",
  closed_by_moderation: "decided",
  removed_by_moderation: "removed",
};

/** What comes next (drawing disputes-desktop "what comes next"), from the server's thread rules. */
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

// ---------- a followed public dispute: its last events ----------

/** The public statuses a followed dispute words (`myDisputes.followed.status.*`); others: none. */
export const FOLLOWED_STATUSES: readonly string[] = [
  "awaiting_response",
  "disputed",
  "unanswered",
  "resolved_by_agreement",
  "closed_by_moderation",
];

/** The part of a followed dispute (`FollowedDisputeOut`) its events come from. */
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
  /** respondent: store | company; claimant: buyer | store (a store's delivery report). */
  who: string;
  entries: number;
  proofs: number;
  outcome: string | null;
}

/** The last three things that happened, newest first (public facts only, masked elsewhere). */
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

// ---------- the empty card ----------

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

/** Which empty card the list shows, in the drawing's order (each says why in its own words). */
export function emptyOf(s: {
  /** Nothing at all yet: no dispute, no draft, nothing followed. */
  nothingYet: boolean;
  query: string;
  filter: Filter;
  tab: Tab;
  /** The tab holds something, before the filter and the search. */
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
