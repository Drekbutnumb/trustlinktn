// @vitest-environment jsdom
/**
 * The moderator frame's own logic: the account lookup (an id, a phone number, neither), the tab
 * pills, the one store of tab numbers (a page's own numbers win, a 403 is never asked again), the
 * toolbar's R and "?" (never while typing; Escape closes the popover without reaching the page).
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { api, ApiError } from "@/lib/api";

import fr from "../../../../../messages/fr.json";
import { loadCounts, publishModCounts, resetModCounts, useModCounts } from "../counts";
import { isCounted, pillText, readLookup } from "../sections";
import { HelpButton, keyCap, RefreshButton } from "../toolbar";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, GET: vi.fn(), POST: vi.fn() } };
});

const get = vi.mocked(api.GET);
/** The paths asked so far (the typed client's overloads hide the mock's arguments). */
const asked = (path: string) =>
  (get.mock.calls as unknown as [string][]).filter(([p]) => p === path).length;
const ok = (data: unknown) => Promise.resolve({ data, error: undefined, response: new Response() });

function withIntl(node: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="fr" messages={fr}>
      {node}
    </NextIntlClientProvider>
  );
}

afterEach(() => {
  cleanup();
  resetModCounts();
  get.mockReset();
});

describe("readLookup", () => {
  it("reads an account id, in lower case", () => {
    expect(readLookup(" 01A1146F-31C2-7E2B-9C3D-0123456789AB ")).toEqual({
      kind: "id",
      id: "01a1146f-31c2-7e2b-9c3d-0123456789ab",
    });
  });
  it("reads a phone number as typed", () => {
    expect(readLookup("+216 20 123 456")).toEqual({ kind: "phone", phone: "+216 20 123 456" });
    expect(readLookup("20123456")).toEqual({ kind: "phone", phone: "20123456" });
  });
  it("says neither for words, short numbers and nothing", () => {
    expect(readLookup("pas-un-identifiant")).toBeNull();
    expect(readLookup("12345")).toBeNull();
    expect(readLookup("   ")).toBeNull();
    expect(readLookup("01a1146f")).toBeNull();
  });
});

describe("tab pills", () => {
  it("shows a number above zero, 99+ past 99", () => {
    expect(pillText(undefined)).toBeNull();
    expect(pillText(0)).toBeNull();
    expect(pillText(7)).toBe("7");
    expect(pillText(99)).toBe("99");
    expect(pillText(140)).toBe("99+");
  });
  it("counts only the sections where something waits for a moderator", () => {
    expect(isCounted("claims")).toBe(true);
    expect(isCounted("tickets")).toBe(true);
    expect(isCounted("appeals")).toBe(true);
    expect(isCounted("system")).toBe(true);
    expect(isCounted("users")).toBe(false);
    expect(isCounted("overview")).toBe(false);
  });
  it("writes the keys of a legend as on the keyboard", () => {
    expect(keyCap("Enter")).toBe("↵");
    expect(keyCap("Escape")).toBe("Esc");
    expect(keyCap("j")).toBe("J");
  });
});

function Probe({
  given,
  viewer,
  role,
}: {
  given?: Parameters<typeof useModCounts>[0];
  viewer?: string | null;
  role?: string | null;
}) {
  const counts = useModCounts(given, viewer, role);
  return <output data-testid="counts">{JSON.stringify(counts)}</output>;
}

describe("the store of tab numbers", () => {
  beforeEach(() => {
    get.mockImplementation(((path: string) => {
      if (path === "/api/v1/moderation/claims") return ok([{}, {}, {}]);
      if (path === "/api/v1/moderation/appeals") return ok([{}, {}]);
      if (path === "/api/v1/admin/tickets") return ok({ counts: { open: 9 } });
      return Promise.reject(new ApiError({ status: 403, code: "forbidden", message: "no" }));
    }) as never);
  });

  it("asks what is missing, keeps a page's own number, leaves a refused one out", async () => {
    render(<Probe given={{ tickets: 4 }} />);
    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId("counts").textContent ?? "{}")).toEqual({
        tickets: 4,
        claims: 3,
        appeals: 2,
      }),
    );
    // the page's tickets were fresh: never asked
    expect(asked("/api/v1/admin/tickets")).toBe(0);
  });

  it("never asks again for a number the viewer may not read", async () => {
    await loadCounts(0);
    expect(asked("/api/v1/admin/stats")).toBe(1);
    await loadCounts(Date.now() + 60_000);
    expect(asked("/api/v1/admin/stats")).toBe(1);
  });

  it("waits for the session, and a moderator never asks for the administrators' numbers", async () => {
    const { rerender } = render(<Probe viewer={null} />);
    expect(get).not.toHaveBeenCalled();
    rerender(<Probe viewer="m1" role="moderator" />);
    await waitFor(() => expect(asked("/api/v1/moderation/claims")).toBe(1));
    expect(asked("/api/v1/admin/stats")).toBe(0);
  });

  it("a page's newer reading replaces the number", () => {
    publishModCounts({ appeals: 5 });
    render(<Probe />);
    act(() => publishModCounts({ appeals: 1 }));
    expect(JSON.parse(screen.getByTestId("counts").textContent ?? "{}").appeals).toBe(1);
  });
});

describe("the toolbar", () => {
  it("R refreshes, but not while typing in a field", () => {
    const onRefresh = vi.fn();
    render(
      withIntl(
        <>
          <input aria-label="champ" />
          <RefreshButton refresh={{ onRefresh }} />
        </>,
      ),
    );
    expect(screen.getByRole("button", { name: /Actualiser/ })).toHaveAttribute(
      "aria-keyshortcuts",
      "r",
    );
    fireEvent.keyDown(document.body, { key: "r" });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByLabelText("champ"), { key: "r" });
    fireEvent.keyDown(document.body, { key: "r", ctrlKey: true });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("? opens the keys and notes; Escape closes them without reaching the page", () => {
    const pageEscape = vi.fn();
    window.addEventListener("keydown", (e) => e.key === "Escape" && pageEscape());
    render(
      withIntl(
        <HelpButton
          refresh
          help={{
            testId: "help",
            notes: <p>Lecture seule</p>,
            groups: [{ title: "Clavier", keys: [{ keys: ["J", "K"], label: "parcourir" }] }],
          }}
        />,
      ),
    );
    expect(screen.queryByTestId("help")).toBeNull();
    fireEvent.keyDown(document.body, { key: "?" });
    const panel = screen.getByTestId("help");
    expect(panel).toHaveTextContent("Lecture seule");
    expect(panel).toHaveTextContent("parcourir");
    expect(panel).toHaveTextContent("Actualiser la page");
    expect(screen.getByRole("button", { name: "Aide et raccourcis clavier" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByTestId("help")).toBeNull();
    expect(pageEscape).not.toHaveBeenCalled();
  });
});
