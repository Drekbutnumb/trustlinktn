import { describe, expect, it } from "vitest";

import {
  claimOrderFacts,
  fileOf,
  fromClaim,
  fromPublic,
  toSegments,
  type Labels,
} from "../adapters";
import type { ClaimDetail, PublicThread } from "../api";

const labels: Labels = { kind: (c) => `kind:${c}`, type: (c) => `type:${c}` };

const text = (t: string, masks: { start: number; end: number; kind: "phone" }[] = []) => ({
  text: t,
  masks,
  withheld: false,
});

const PUBLIC = {
  case_number: "TL-2026-0143",
  title: text("Robe reçue dans une autre couleur"),
  story: text(""),
  respondent: {
    kind: "store",
    name: "Chic Store",
    platform: "instagram",
    handle: "chic.store.demo",
    url: "https://instagram.com/chic.store.demo",
    profile_id: "p-1",
    slug: "chic-store",
    carrier_code: null,
    owner_verified: true,
    verification_kind: "social",
  },
  claimant: { kind: "buyer", member_since: 2025 },
  public_state: "verified",
  status: "disputed",
  answered: true,
  outcome: null,
  type: "wrong_variant",
  amount: "89.000",
  currency: "TND",
  incident_date: "2026-09-12",
  platform: "instagram",
  filed_at: "2026-09-15T09:00:00Z",
  published_at: "2026-09-15T10:00:00Z",
  activity_at: "2026-09-17T10:00:00Z",
  response_deadline: null,
  claimant_side: { entries: 1, proofs: 2, last_at: null },
  respondent_side: { entries: 1, proofs: 1, last_at: null },
  last_move: { kind: "response", side: "respondent", at: "2026-09-17T10:00:00Z" },
  viewer_role: "guest",
  claim_id: null,
  verified_at: "2026-09-16T10:00:00Z",
  timeline: [],
  entries: [
    {
      number: 1,
      side: "claimant",
      kind: "opening",
      at: "2026-09-15T09:00:00Z",
      text: text("Appelez le ••• pour voir.", [{ start: 11, end: 14, kind: "phone" }]),
      proofs: [1, 2],
    },
    {
      number: 2,
      side: "respondent",
      kind: "response",
      at: "2026-09-17T10:00:00Z",
      text: text("Même lot."),
      proofs: [3],
    },
  ],
  files: [
    {
      number: 1,
      side: "claimant",
      kind: "chat_screenshot",
      media: "image",
      status: "masked",
      url: null,
    },
    {
      number: 2,
      side: "claimant",
      kind: "item_photo",
      media: "image",
      status: "awaiting_masking",
      url: null,
    },
    {
      number: 3,
      side: "respondent",
      kind: "item_photo",
      media: "image",
      status: "masked",
      url: null,
    },
  ],
  checks: [{ code: "target_in_evidence", proofs: [1] }],
  open_proposal: null,
  order: {
    reference: "CS-1042",
    ordered_on: "2026-09-12",
    delivered_on: "2026-09-15",
    payment_method: "cod",
  },
  turn_holder: "claimant",
  turn_deadline: "2026-09-27T18:00:00Z",
} as unknown as PublicThread;

describe("toSegments", () => {
  it("cuts the text around its masks", () => {
    expect(
      toSegments(text("Appelez le ••• pour voir.", [{ start: 11, end: 14, kind: "phone" }])),
    ).toEqual([
      { kind: "text", text: "Appelez le " },
      { kind: "mask", what: "phone" },
      { kind: "text", text: " pour voir." },
    ]);
    expect(toSegments({ text: null, masks: [], withheld: true })).toEqual([]);
  });
});

describe("fromPublic", () => {
  it("builds the masked thread: turns, proofs, the store and the state", () => {
    const view = fromPublic(PUBLIC, { labels, proofUrl: (n) => `/p/${n}` });
    expect(view.viewer).toBe("guest");
    expect(view.state).toBe("verified");
    expect(view.status).toBe("disputed");
    expect(view.target).toMatchObject({
      name: "Chic Store",
      initials: "CS",
      href: "/stores/chic-store",
    });
    const entries = view.blocks.flatMap((b) => (b.type === "entry" ? [b.entry] : []));
    expect(entries.map((e) => [e.kind, e.side, e.turn])).toEqual([
      ["claim", "buyer", 0],
      ["reply", "seller", 1],
    ]);
    expect(entries[0].proofs.map((p) => [p.number, p.src, p.awaitingMask])).toEqual([
      [1, "/p/1", false],
      [2, null, true],
    ]);
    expect(view.blocks.some((b) => b.type === "rule" && b.label === "turn" && b.turn === 1)).toBe(
      true,
    );
    expect(view.blocks.slice(0, 2).map((b) => b.type)).toEqual(["entry", "rule"]);
    expect(view.turn).toMatchObject({ awaited: "buyer", until: "2026-09-27T18:00:00Z" });
    expect(view.order).toEqual({
      reference: "CS-1042",
      orderedOn: "2026-09-12",
      deliveredOn: "2026-09-15",
      cod: true,
    });
    expect(view.claimantSince).toBe(2025);
    expect(view.target?.link).toBe("instagram.com/chic.store.demo");
    expect(view.counts).toEqual({ entries: 2, proofs: 3 });
    expect(view.typeCode).toBe("wrong_variant");
    expect(view.timeline).toEqual([]);
  });

  it("keeps the storyline masked, a step with a label word withheld", () => {
    const view = fromPublic(
      {
        ...PUBLIC,
        timeline: [
          {
            at: "2026-09-12T10:02",
            text: text("Appel au ••• sans réponse", [{ start: 9, end: 12, kind: "phone" }]),
          },
          { at: "2026-09-13T09:00", text: { text: null, masks: [], withheld: true } },
        ],
      } as unknown as PublicThread,
      { labels, proofUrl: (n) => `/p/${n}` },
    );
    expect(view.timeline).toEqual([
      {
        at: "2026-09-12T10:02",
        text: [
          { kind: "text", text: "Appel au " },
          { kind: "mask", what: "phone" },
          { kind: "text", text: " sans réponse" },
        ],
        withheld: false,
      },
      { at: "2026-09-13T09:00", text: [], withheld: true },
    ]);
  });
});

describe("fromClaim", () => {
  const CLAIM = {
    id: "c-1",
    title: "Robe reçue dans une autre couleur",
    type: null,
    reporter_role: "buyer",
    status: "awaiting_response",
    outcome: null,
    visibility: "public",
    incident_date: "2026-09-12",
    amount: "89.000",
    currency: "TND",
    created_at: "2026-09-15T09:00:00Z",
    content_hidden: false,
    viewer_role: "respondent",
    public_state: "unverified",
    case_number: "TL-2026-0143",
    outcome_reason: null,
    outcome_set_at: null,
    open_resolution: null,
    more_evidence_request: null,
    allowed_entry_types: ["response"],
    can_propose_resolution: true,
    turn: {
      state: "open",
      holder: "respondent",
      number: 1,
      deadline: "2026-09-25T09:00:00Z",
      can_write: true,
      can_add: false,
      late_reply: false,
    },
    entries: [
      {
        id: "e1",
        role: "claimant",
        entry_type: "claim",
        text: "La robe est verte, pas rouge.",
        status: "visible",
        created_at: "2026-09-15T09:00:00Z",
        turn: 0,
        slot: "opening",
        evidence: [{ id: "ev1", kind: "chat_screenshot", viewable: true }],
      },
    ],
  } as unknown as ClaimDetail;

  it("gives the store its turn, the originals and its proofs' links", () => {
    const view = fromClaim(CLAIM, { labels, proofUrls: { ev1: "https://s3/ev1" }, target: null });
    expect(view.viewer).toBe("store");
    expect(view.state).toBe("unverified");
    expect(view.status).toBe("awaiting");
    expect(view.turn).toMatchObject({ awaited: "seller", canWrite: true, limit: false });
    const first = view.blocks.find((b) => b.type === "entry");
    expect(first?.type === "entry" && first.entry.proofs[0]).toMatchObject({
      number: 1,
      kindLabel: "kind:chat_screenshot",
      src: "https://s3/ev1",
    });
    expect(
      view.blocks.some((b) => b.type === "system" && b.line.key === "publishedUnverified"),
    ).toBe(true);
  });

  it("shows the claimant the moderator's own words when more evidence is asked", () => {
    const asked = {
      ...CLAIM,
      viewer_role: "claimant",
      status: "submitted",
      public_state: "private",
      more_evidence_request: {
        note: "  The shop name on the screenshot is not the store you reported. Add a capture of its page.  ",
        requested_at: "2026-09-16T10:00:00Z",
      },
    } as unknown as ClaimDetail;
    const line = fromClaim(asked, { labels, proofUrls: {}, target: null }).blocks.find(
      (b) => b.type === "system" && b.line.key === "evidenceRequested",
    );
    expect(line?.type === "system" && line.line.quote).toBe(
      "The shop name on the screenshot is not the store you reported. Add a capture of its page.",
    );
    const empty = {
      ...asked,
      more_evidence_request: { note: null, requested_at: "2026-09-16T10:00:00Z" },
    } as unknown as ClaimDetail;
    const bare = fromClaim(empty, { labels, proofUrls: {}, target: null }).blocks.find(
      (b) => b.type === "system" && b.line.key === "evidenceRequested",
    );
    expect(bare?.type === "system" && "quote" in bare.line).toBe(false);
  });

  it("keeps the originals from the store until a moderator approved the claim", () => {
    const waiting = {
      ...CLAIM,
      entries: [
        {
          ...CLAIM.entries[0],
          evidence: [
            { id: "ev1", kind: "chat_screenshot", mime: "image/jpeg", viewable: false },
            { id: "ev2", kind: "item_photo", mime: "image/jpeg", viewable: false },
          ],
        },
      ],
    } as unknown as ClaimDetail;
    const view = fromClaim(waiting, {
      labels,
      proofUrls: { ev1: "https://s3/redacted/ev1.jpg" },
      target: null,
    });
    const first = view.blocks.find((b) => b.type === "entry");
    const proofs = first?.type === "entry" ? first.entry.proofs : [];
    expect(proofs.map((p) => [p.src, p.masked, p.afterReview])).toEqual([
      ["https://s3/redacted/ev1.jpg", true, true],
      [null, false, true],
    ]);

    const reporter = fromClaim({ ...waiting, viewer_role: "claimant" } as unknown as ClaimDetail, {
      labels,
      proofUrls: {},
      target: null,
    });
    const own = reporter.blocks.find((b) => b.type === "entry");
    expect(own?.type === "entry" && own.entry.proofs.every((p) => !p.afterReview)).toBe(true);
  });

  it("gives the parties the storyline as written and the type's code", () => {
    const view = fromClaim(
      {
        ...CLAIM,
        type: "paid_not_received",
        timeline: [{ at: "2026-09-01T10:02", event: "Payé 85 DT par D17" }],
      } as unknown as ClaimDetail,
      { labels, proofUrls: {}, target: null },
    );
    expect(view.typeCode).toBe("paid_not_received");
    expect(view.timeline).toEqual([
      {
        at: "2026-09-01T10:02",
        text: [{ kind: "text", text: "Payé 85 DT par D17" }],
        withheld: false,
      },
    ]);
  });

  it("shows nothing of a hidden claim", () => {
    const view = fromClaim(
      {
        ...CLAIM,
        content_hidden: true,
        public_state: null,
        timeline: null,
      } as unknown as ClaimDetail,
      { labels, proofUrls: {}, target: null },
    );
    expect(view.state).toBe("private");
    expect(view.title).toEqual([]);
    expect(view.blocks.some((b) => b.type === "entry")).toBe(false);
    expect(view.timeline).toEqual([]);
  });

  it("reads a store's claim about a buyer with the store as the reporter", () => {
    const view = fromClaim(
      { ...CLAIM, reporter_role: null, direction: "seller_to_buyer" } as unknown as ClaimDetail,
      { labels, proofUrls: {}, target: null },
    );
    expect(view.reporterSide).toBe("seller");
    const first = view.blocks.find((b) => b.type === "entry");
    expect(first?.type === "entry" && first.entry.side).toBe("seller");
    expect(view.turn?.awaited).toBe("buyer");
  });

  it("keeps a late answer open after the deadline (it reopens the dispute)", () => {
    const view = fromClaim(
      {
        ...CLAIM,
        status: "unanswered",
        outcome: "unanswered",
        turn: { ...CLAIM.turn, state: "closed", holder: null, deadline: null, late_reply: true },
      } as unknown as ClaimDetail,
      { labels, proofUrls: {}, target: null },
    );
    expect(view.status).toBe("unanswered");
    expect(view.ending).toBeNull();
    expect(view.turn).toMatchObject({ canWrite: true, late: true });
    const closed = fromClaim(
      {
        ...CLAIM,
        status: "unanswered",
        turn: { ...CLAIM.turn, state: "closed", can_write: false, late_reply: false },
      } as unknown as ClaimDetail,
      { labels, proofUrls: {}, target: null },
    );
    expect(closed.turn).toBeNull();
  });

  it("shows both sides the order's reference and date", () => {
    const order = {
      reference: "TL8K2P",
      created_at: "2026-10-01T10:00:00Z",
      total: "75.000",
      currency: "TND",
      source: "book",
      status: "refused",
    };
    const view = fromClaim({ ...CLAIM, order } as unknown as ClaimDetail, {
      labels,
      proofUrls: {},
      target: null,
    });
    expect(view.order).toEqual({
      reference: "TL8K2P",
      orderedOn: "2026-10-01T10:00:00Z",
      deliveredOn: null,
      cod: false,
      total: "75.000",
      currency: "TND",
    });
    expect(claimOrderFacts({ ...order, source: "market" })?.cod).toBe(true);
    expect(claimOrderFacts(null)).toBeNull();
  });
});

describe("fileOf (a proof's file)", () => {
  it("draws pictures, opens a PDF or a video as a file", () => {
    expect(fileOf("image/png")).toBe("image");
    expect(fileOf("application/pdf")).toBe("document");
    expect(fileOf("video/mp4")).toBe("video");
    expect(fileOf(undefined)).toBe("image");
  });
});
