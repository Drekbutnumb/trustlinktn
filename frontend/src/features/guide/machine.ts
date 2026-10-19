import type { GuideServer } from "./api";
import {
  CHAPTERS,
  chapterSteps,
  chaptersFor,
  nextStep,
  previousStep,
  type ChapterKey,
  type GuideAction,
  type GuideContext,
} from "./data";

export type WelcomeReason = "first" | "later" | "menu";

export type GuideView =
  | { kind: "closed" }
  | { kind: "welcome"; reason: WelcomeReason }
  | { kind: "resume" }
  | { kind: "storeReady" }
  | { kind: "tour"; chapter: ChapterKey; step: string; quitting: boolean }
  | { kind: "end"; chapter: ChapterKey | null };

export interface GuideState {
  server: GuideServer | null;
  view: GuideView;
  autoShown: boolean;
}

export interface GuideEffect {
  action: GuideAction;
  chapter?: ChapterKey;
  step?: string;
}

export type GuideEvent =
  | { type: "loaded"; server: GuideServer }
  | { type: "auto" }
  | { type: "open" }
  | { type: "begin"; chapter?: ChapterKey }
  | { type: "resume" }
  | { type: "restart" }
  | { type: "next" }
  | { type: "back" }
  | { type: "quit" }
  | { type: "stay" }
  | { type: "later" }
  | { type: "dismiss" }
  | { type: "finish" }
  | { type: "reset" };

export const INITIAL: GuideState = { server: null, view: { kind: "closed" }, autoShown: false };

const CLOSED: GuideView = { kind: "closed" };

export function contextOf(server: GuideServer): GuideContext {
  return { track: server.track, storeKind: server.store_kind, storeSlug: server.store_slug };
}

export function isChapter(key: string | null | undefined): key is ChapterKey {
  return CHAPTERS.some((c) => c.key === key);
}

export function allDone(server: GuideServer): boolean {
  return chaptersFor(contextOf(server)).every((c) => server.chapters_done.includes(c.key));
}

export function autoView(server: GuideServer): GuideView | null {
  if (!server.auto_open) return null;
  switch (server.open_reason) {
    case "first":
      return { kind: "welcome", reason: "first" };
    case "later":
      return { kind: "welcome", reason: "later" };
    case "track_changed":
      return { kind: "storeReady" };
    case "resume":
      return isChapter(server.chapter) && server.chapters_done.includes(server.chapter)
        ? { kind: "end", chapter: server.chapter }
        : { kind: "resume" };
    default:
      return null;
  }
}

export function resumePoint(server: GuideServer): { chapter: ChapterKey; step: string } | null {
  const ctx = contextOf(server);
  const chapter: ChapterKey = isChapter(server.chapter) ? server.chapter : "essentials";
  const steps = chapterSteps(ctx, chapter);
  if (steps.length === 0) return null;
  const step = steps.find((s) => s.key === server.step) ?? steps[0]!;
  return { chapter, step: step.key };
}

function withDone(server: GuideServer, chapter: ChapterKey): GuideServer {
  return server.chapters_done.includes(chapter)
    ? server
    : { ...server, chapters_done: [...server.chapters_done, chapter] };
}

const same = (state: GuideState): [GuideState, GuideEffect[]] => [state, []];

export function transition(state: GuideState, event: GuideEvent): [GuideState, GuideEffect[]] {
  const { server, view } = state;
  switch (event.type) {
    case "reset":
      return [INITIAL, []];
    case "loaded":
      return [
        {
          ...state,
          server: server
            ? {
                ...event.server,
                chapters_done: [
                  ...event.server.chapters_done,
                  ...server.chapters_done.filter((c) => !event.server.chapters_done.includes(c)),
                ],
              }
            : event.server,
        },
        [],
      ];
    case "auto": {
      if (!server || state.autoShown || view.kind !== "closed") return same(state);
      const next = autoView(server);
      return next ? [{ ...state, view: next, autoShown: true }, []] : same(state);
    }
    case "open": {
      if (!server) return same(state);
      const essentialsDone = server.chapters_done.includes("essentials");
      return [
        {
          ...state,
          autoShown: true,
          view: essentialsDone
            ? { kind: "end", chapter: null }
            : { kind: "welcome", reason: "menu" },
        },
        [],
      ];
    }
    case "begin": {
      if (!server) return same(state);
      const chapter = event.chapter ?? "essentials";
      const first = chapterSteps(contextOf(server), chapter)[0];
      if (!first) return same(state);
      return [
        {
          ...state,
          autoShown: true,
          view: { kind: "tour", chapter, step: first.key, quitting: false },
        },
        [{ action: "start", chapter, step: first.key }],
      ];
    }
    case "resume": {
      if (!server) return same(state);
      const at = resumePoint(server);
      if (!at) return same(state);
      return [
        { ...state, autoShown: true, view: { kind: "tour", ...at, quitting: false } },
        [{ action: "step", chapter: at.chapter, step: at.step }],
      ];
    }
    case "restart": {
      if (!server) return same(state);
      const first = chapterSteps(contextOf(server), "essentials")[0];
      if (!first) return same(state);
      return [
        {
          ...state,
          autoShown: true,
          server: { ...server, chapters_done: [], status: "active" },
          view: { kind: "tour", chapter: "essentials", step: first.key, quitting: false },
        },
        [{ action: "restart" }, { action: "step", chapter: "essentials", step: first.key }],
      ];
    }
    case "next":
    case "back": {
      if (!server || view.kind !== "tour" || view.quitting) return same(state);
      const steps = chapterSteps(contextOf(server), view.chapter);
      const to =
        event.type === "next" ? nextStep(steps, view.step) : previousStep(steps, view.step);
      if (to) {
        return [
          { ...state, view: { ...view, step: to.key } },
          [{ action: "step", chapter: view.chapter, step: to.key }],
        ];
      }
      if (event.type === "back") return same(state);
      return [
        {
          ...state,
          server: withDone(server, view.chapter),
          view: { kind: "end", chapter: view.chapter },
        },
        [{ action: "chapter_done", chapter: view.chapter }],
      ];
    }
    case "quit":
      return view.kind === "tour"
        ? [{ ...state, view: { ...view, quitting: true } }, []]
        : same(state);
    case "stay":
      return view.kind === "tour"
        ? [{ ...state, view: { ...view, quitting: false } }, []]
        : same(state);
    case "later":
      return view.kind === "closed"
        ? same(state)
        : [{ ...state, view: CLOSED }, [{ action: "later" }]];
    case "dismiss":
      return view.kind === "closed"
        ? same(state)
        : [{ ...state, view: CLOSED }, [{ action: "dismiss" }]];
    case "finish":
      return view.kind === "closed"
        ? same(state)
        : [{ ...state, view: CLOSED }, [{ action: "finish" }]];
  }
}
