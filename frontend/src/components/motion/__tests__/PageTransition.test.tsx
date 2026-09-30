/**
 * `PageTransition` and `SharedElement` (PageTransition.tsx) hand React's `<ViewTransition>` the
 * classes that globals.css animates ("Page transitions"), and "none" under reduced motion.
 *
 * The npm React that Vitest loads has no `ViewTransition` (only the canary React bundled by
 * Next's App Router has it), so this file adds a recording one to `react`. The fallback without
 * it is tested in viewTransitions.test.tsx.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PageTransition, SharedElement } from "../PageTransition";
import { MORPH_CLASS, PAGE_TRANSITION_CLASS, SHARED_ELEMENTS } from "../viewTransitions";
import { stubReducedMotion } from "./helpers";

/** The props (children aside) of the last render of each recorded `<ViewTransition>`. */
const recorded = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  function ViewTransition({ children, ...props }: { children?: React.ReactNode }) {
    recorded.props.push(props);
    return actual.createElement(actual.Fragment, null, children);
  }
  return { ...actual, ViewTransition };
});

const last = () => recorded.props.at(-1);

beforeEach(() => {
  recorded.props = [];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PageTransition", () => {
  it("renders the page as it is inside a <ViewTransition>", () => {
    render(
      <PageTransition>
        <main id="main">page</main>
      </PageTransition>,
    );
    expect(screen.getByRole("main")).toHaveTextContent("page");
    expect(recorded.props).not.toHaveLength(0);
  });

  it("crossfades the page on enter and exit only (updates inside the page never animate)", () => {
    stubReducedMotion(false);
    render(
      <PageTransition>
        <main />
      </PageTransition>,
    );
    expect(last()).toEqual({
      enter: PAGE_TRANSITION_CLASS,
      exit: PAGE_TRANSITION_CLASS,
      default: "none",
    });
  });

  it("animates nothing under reduced motion, and follows the setting live", () => {
    const preference = stubReducedMotion(true);
    render(
      <PageTransition>
        <main />
      </PageTransition>,
    );
    expect(last()).toEqual({ enter: "none", exit: "none", default: "none" });

    act(() => preference.set(false));
    expect(last()).toMatchObject({ enter: PAGE_TRANSITION_CLASS, exit: PAGE_TRANSITION_CLASS });
  });
});

describe("SharedElement", () => {
  it("names the element and morphs it with the class of its kind", () => {
    stubReducedMotion(false);
    render(
      <SharedElement name={SHARED_ELEMENTS.signUpCard} kind="trigger">
        <button type="button">Créer un compte</button>
      </SharedElement>,
    );
    expect(screen.getByRole("button", { name: "Créer un compte" })).toBeInTheDocument();
    expect(last()).toEqual({
      name: SHARED_ELEMENTS.signUpCard,
      share: `${MORPH_CLASS} ${MORPH_CLASS}-trigger`,
      default: "none",
    });
  });

  it("uses the panel class for the big surface it opens into", () => {
    render(
      <SharedElement name={SHARED_ELEMENTS.signUpCard} kind="panel">
        <section />
      </SharedElement>,
    );
    expect(last()).toMatchObject({ share: `${MORPH_CLASS} ${MORPH_CLASS}-panel` });
  });

  it("never morphs under reduced motion (it keeps its name, the pair just does not animate)", () => {
    stubReducedMotion(true);
    render(
      <SharedElement name={SHARED_ELEMENTS.signUpCard} kind="panel">
        <section />
      </SharedElement>,
    );
    expect(last()).toEqual({ name: SHARED_ELEMENTS.signUpCard, share: "none", default: "none" });
  });
});
