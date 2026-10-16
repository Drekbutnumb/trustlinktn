import { describe, expect, it } from "vitest";

import type { GuideServer } from "../api";
import {
  allDone,
  autoView,
  INITIAL,
  resumePoint,
  transition,
  type GuideEvent,
  type GuideState,
} from "../machine";

function server(over: Partial<GuideServer> = {}): GuideServer {
  return {
    status: "new",
    track: "buyer",
    store_kind: null,
    store_slug: null,
    chapter: null,
    step: null,
    chapters_done: [],
    later_count: 0,
    later_max: 3,
    auto_open: true,
    open_reason: "first",
    ...over,
  };
}

const loaded = (over: Partial<GuideServer> = {}): GuideState =>
  transition(INITIAL, { type: "loaded", server: server(over) })[0];

/** Run events one after the other; the calls sent, in order. */
function run(state: GuideState, ...events: GuideEvent[]) {
  const calls: unknown[] = [];
  for (const e of events) {
    const [next, effects] = transition(state, e);
    state = next;
    calls.push(...effects);
  }
  return { state, calls };
}

describe("opening by itself", () => {
  it("opens the welcome on a first visit, once a page session", () => {
    const { state } = run(loaded(), { type: "auto" });
    expect(state.view).toEqual({ kind: "welcome", reason: "first" });
    const again = run({ ...state, view: { kind: "closed" } }, { type: "auto" });
    expect(again.state.view).toEqual({ kind: "closed" });
  });

  it("says why it opens: later, resume, a store verified since", () => {
    expect(autoView(server({ open_reason: "later" }))).toEqual({
      kind: "welcome",
      reason: "later",
    });
    expect(autoView(server({ open_reason: "resume", status: "active" }))).toEqual({
      kind: "resume",
    });
    expect(autoView(server({ open_reason: "track_changed", track: "store" }))).toEqual({
      kind: "storeReady",
    });
    expect(autoView(server({ auto_open: false, open_reason: null }))).toBeNull();
  });

  it("resumes on the end window when the chapter under way was finished", () => {
    const s = server({
      open_reason: "resume",
      status: "active",
      chapter: "essentials",
      step: "privacy",
      chapters_done: ["essentials"],
    });
    expect(autoView(s)).toEqual({ kind: "end", chapter: "essentials" });
  });

  it("does nothing before the server answered", () => {
    expect(run(INITIAL, { type: "auto" }).state).toBe(INITIAL);
    expect(run(INITIAL, { type: "begin" }).calls).toEqual([]);
  });
});

describe("the welcome", () => {
  it("starts the essentials on their first step", () => {
    const { state, calls } = run(loaded(), { type: "auto" }, { type: "begin" });
    expect(state.view).toEqual({
      kind: "tour",
      chapter: "essentials",
      step: "check",
      quitting: false,
    });
    expect(calls).toEqual([{ action: "start", chapter: "essentials", step: "check" }]);
  });

  it("'Plus tard' and 'Ne plus afficher' close it and tell the server", () => {
    expect(run(loaded(), { type: "auto" }, { type: "later" })).toMatchObject({
      state: { view: { kind: "closed" } },
      calls: [{ action: "later" }],
    });
    expect(run(loaded(), { type: "auto" }, { type: "dismiss" })).toMatchObject({
      state: { view: { kind: "closed" } },
      calls: [{ action: "dismiss" }],
    });
  });

  it("opens from the account menu, or 'Pour aller plus loin' once the essentials are done", () => {
    expect(run(loaded(), { type: "open" }).state.view).toEqual({ kind: "welcome", reason: "menu" });
    expect(run(loaded({ chapters_done: ["essentials"] }), { type: "open" }).state.view).toEqual({
      kind: "end",
      chapter: null,
    });
  });
});

describe("the steps", () => {
  const touring = () => run(loaded(), { type: "begin" }).state;

  it("moves forward and back, telling the server each step", () => {
    const { state, calls } = run(touring(), { type: "next" }, { type: "next" }, { type: "back" });
    expect(state.view).toMatchObject({ kind: "tour", step: "feed" });
    expect(calls).toEqual([
      { action: "step", chapter: "essentials", step: "feed" },
      { action: "step", chapter: "essentials", step: "states" },
      { action: "step", chapter: "essentials", step: "feed" },
    ]);
  });

  it("never goes back before the first step", () => {
    const { state, calls } = run(touring(), { type: "back" });
    expect(state.view).toMatchObject({ step: "check" });
    expect(calls).toEqual([]);
  });

  it("ends a chapter on the end window, the chapter kept as done at once", () => {
    const events: GuideEvent[] = Array.from({ length: 6 }, () => ({ type: "next" }));
    const { state, calls } = run(touring(), ...events);
    expect(state.view).toEqual({ kind: "end", chapter: "essentials" });
    expect(state.server?.chapters_done).toEqual(["essentials"]);
    expect(calls.at(-1)).toEqual({ action: "chapter_done", chapter: "essentials" });
  });

  it("asks before quitting, and goes back to the step on 'Continuer'", () => {
    const quitting = run(touring(), { type: "quit" }).state;
    expect(quitting.view).toMatchObject({ kind: "tour", quitting: true });
    // the steps wait while the question is asked
    expect(run(quitting, { type: "next" }).calls).toEqual([]);
    expect(run(quitting, { type: "stay" }).state.view).toMatchObject({ quitting: false });
    expect(run(quitting, { type: "later" })).toMatchObject({
      state: { view: { kind: "closed" } },
      calls: [{ action: "later" }],
    });
    expect(run(quitting, { type: "dismiss" }).calls).toEqual([{ action: "dismiss" }]);
  });

  it("starts any chapter of the end window, then finishes", () => {
    const end = run(
      touring(),
      ...Array.from({ length: 6 }, () => ({ type: "next" }) as const),
    ).state;
    const shop = run(end, { type: "begin", chapter: "shop" });
    expect(shop.state.view).toMatchObject({ kind: "tour", chapter: "shop", step: "market" });
    expect(run(end, { type: "finish" })).toMatchObject({
      state: { view: { kind: "closed" } },
      calls: [{ action: "finish" }],
    });
  });
});

describe("resume and restart", () => {
  it("'Reprendre' goes to the stored step", () => {
    const s = loaded({
      status: "active",
      chapter: "essentials",
      step: "claim",
      open_reason: "resume",
    });
    const { state, calls } = run(s, { type: "auto" }, { type: "resume" });
    expect(state.view).toMatchObject({ kind: "tour", chapter: "essentials", step: "claim" });
    expect(calls).toEqual([{ action: "step", chapter: "essentials", step: "claim" }]);
  });

  it("falls back to the chapter's first step when the stored one is not offered any more", () => {
    expect(resumePoint(server({ chapter: "essentials", step: "today" }))).toEqual({
      chapter: "essentials",
      step: "check",
    });
    expect(resumePoint(server({ chapter: "nope", step: null }))).toEqual({
      chapter: "essentials",
      step: "check",
    });
  });

  it("'Recommencer' empties the chapters done and starts again", () => {
    const s = loaded({ chapters_done: ["essentials", "shop"], status: "active" });
    const { state, calls } = run(s, { type: "restart" });
    expect(state.server?.chapters_done).toEqual([]);
    expect(state.view).toMatchObject({ kind: "tour", chapter: "essentials", step: "check" });
    expect(calls).toEqual([
      { action: "restart" },
      { action: "step", chapter: "essentials", step: "check" },
    ]);
  });
});

describe("the server's answers", () => {
  it("never takes back a chapter done here by a late answer", () => {
    const done = { ...loaded(), server: server({ chapters_done: ["essentials"] }) };
    const next = transition(done, { type: "loaded", server: server({ chapters_done: [] }) })[0];
    expect(next.server?.chapters_done).toEqual(["essentials"]);
  });

  it("knows when every chapter is done", () => {
    expect(allDone(server({ chapters_done: ["essentials", "shop", "community", "account"] }))).toBe(
      true,
    );
    expect(allDone(server({ chapters_done: ["essentials"] }))).toBe(false);
  });

  it("forgets everything on reset", () => {
    expect(run(loaded(), { type: "reset" }).state).toEqual(INITIAL);
  });
});
