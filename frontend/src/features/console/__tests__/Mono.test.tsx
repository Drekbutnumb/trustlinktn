// @vitest-environment jsdom
/**
 * Bidi isolation of the mono data. On /ar the bidi algorithm treats the spaces and
 * punctuation between digits as right-to-left: the phone-gate line `+216 22 123 456`
 * was drawn `456 123 22 +216`, the permalink out of order and a lone `@handle` as
 * `handle@`. Every handle, number, permalink and scan id is now an LTR isolate
 * (`dir="ltr"`, which implies `unicode-bidi: isolate`) whatever the page direction.
 * jsdom does not run the bidi algorithm, so the assertions are on the attribute.
 * The span itself is the shared `Mono` of `@/components/ui` (its own test covers the classes).
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import fr from "../../../../messages/fr.json";
import { ConsoleEmpty } from "../components/ConsoleEmpty";
import { ConsoleError } from "../components/ConsoleError";
import { PhoneGate, StoreGate } from "../components/ConsoleGates";
import { ConsoleHeader } from "../components/ConsoleHeader";
import { ConsoleReport } from "../components/ConsoleReport";
import { ConsoleReportCompact } from "../components/ConsoleReportCompact";
import { ConsoleScanning } from "../components/ConsoleScanning";
import { HandleLine } from "../components/parts";
import { mapLookup, type ConsoleChrome } from "../view";
import { CORROBORATED, REFERENCE, UNKNOWN_STORE } from "./fixtures";

// The report links with next-intl's Link: pretend we are on the French landing page.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useParams: () => ({ locale: "fr" }) };
});

// No network: `GET /reference` answers from the fixture.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    lookupStore: vi.fn(),
    useReference: () => ({
      status: "ready",
      data: REFERENCE,
      error: null,
      loading: false,
      reload: vi.fn(),
    }),
  };
});

/** French messages inside a right-to-left block: the worst case for the mono data. */
function renderRtl(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <div dir="rtl">{ui}</div>
    </NextIntlClientProvider>,
  );
}

const DONE_CHROME: ConsoleChrome = {
  brackets: "done",
  led2: true,
  led3: true,
  segmentsActive: 4,
  segmentsComplete: true,
  glow: "45%",
  scanning: false,
  done: true,
};

/** jsdom has no clipboard: a fake `navigator.clipboard` for the test, removed afterwards. */
function stubClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("HandleLine", () => {
  it("isolates the handle (a lone `@handle` would otherwise end with the `@`)", () => {
    renderRtl(<HandleLine handle="@bestdeals.tn.demo" />);
    const handle = screen.getByText("@bestdeals.tn.demo");
    expect(handle).toHaveAttribute("dir", "ltr");
    expect(handle).toHaveAttribute("data-slot", "handle");
    expect(handle).toHaveClass("font-mono");
    // No scannable value given: nothing to copy, no button.
    expect(screen.queryByRole("button", { name: "Copier l'identifiant" })).toBeNull();
  });

  it("copies the scannable link, never the display string the scanner rejects", async () => {
    const writeText = stubClipboard();
    renderRtl(
      <HandleLine handle="tiktok: @bestdeals.tn.demo" copyText="tiktok.com/@bestdeals.tn.demo" />,
    );
    // The display string stays on screen for reading.
    expect(screen.getByText("tiktok: @bestdeals.tn.demo")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Copier l'identifiant" });
    fireEvent.click(button);
    expect(writeText).toHaveBeenCalledTimes(1);
    // `POST /lookup/store {"url": "tiktok: @bestdeals.tn.demo"}` is a 422 invalid_identifier.
    expect(writeText).toHaveBeenCalledWith("tiktok.com/@bestdeals.tn.demo");
    await waitFor(() => expect(button).toHaveAttribute("data-copied"));
  });
});

describe("report and empty result: the copy button holds the scanned link", () => {
  it.each([
    ["report", "tiktok.com/@bestdeals.tn.demo"],
    ["report scanned by a former handle", "tiktok.com/@bestdeals.demo"],
  ])("%s", (_name, input) => {
    const writeText = stubClipboard();
    renderRtl(
      <ConsoleReport
        view={mapLookup(CORROBORATED)}
        input={input}
        platform={null}
        scanId="k7p2q"
        clock="12:34:56"
        reference={REFERENCE}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copier l'identifiant" }));
    expect(writeText).toHaveBeenCalledWith(input);
  });

  it("empty result", () => {
    const writeText = stubClipboard();
    renderRtl(
      <ConsoleEmpty
        view={mapLookup(UNKNOWN_STORE)}
        input="instagram.com/nouvelle.boutique.demo"
        platform="instagram"
      />,
    );
    expect(screen.getByText(UNKNOWN_STORE.display)).toHaveAttribute("dir", "ltr");
    fireEvent.click(screen.getByRole("button", { name: "Copier l'identifiant" }));
    expect(writeText).toHaveBeenCalledWith("instagram.com/nouvelle.boutique.demo");
  });
});

describe("console states: every mono identifier, number and link is an LTR isolate", () => {
  it("phone gate and store gate: the number line", () => {
    renderRtl(<PhoneGate input="+216 22 123 456" />);
    expect(screen.getByText("+216 22 123 456")).toHaveAttribute("dir", "ltr");
    cleanup();
    renderRtl(<StoreGate input="+216 29 510 107" />);
    expect(screen.getByText("+216 29 510 107")).toHaveAttribute("dir", "ltr");
  });

  it("scanning: the input line", () => {
    renderRtl(<ConsoleScanning input="tiktok.com/@bestdeals.tn.demo" step={0} logs={[]} />);
    expect(screen.getByText("tiktok.com/@bestdeals.tn.demo")).toHaveAttribute("dir", "ltr");
  });

  it("error: the input line", () => {
    renderRtl(
      <ConsoleError
        input="instagram.com/x"
        error={{
          kind: "generic",
          code: "internal_error",
          status: 500,
          retryAfterSeconds: null,
          starting: false,
        }}
        errorAt={null}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByText("instagram.com/x")).toHaveAttribute("dir", "ltr");
  });

  it("header: the scan id", () => {
    renderRtl(
      <ConsoleHeader
        mode="buyer"
        chrome={DONE_CHROME}
        scanId="k7p2q"
        clock="12:34:56"
        onReset={vi.fn()}
      />,
    );
    expect(screen.getByText("#k7p2q")).toHaveAttribute("dir", "ltr");
  });

  it("report: the headline, the identity tree chips, the permalink and the scan line", () => {
    const { container } = renderRtl(
      <ConsoleReport
        view={mapLookup(CORROBORATED)}
        input="tiktok.com/@bestdeals.tn.demo"
        platform={null}
        scanId="k7p2q"
        clock="12:34:56"
        reference={REFERENCE}
      />,
    );
    expect(screen.getByText("tiktok: @bestdeals.tn.demo")).toHaveAttribute("dir", "ltr");

    const tree = container.querySelector("[data-slot='identity-tree']");
    expect(tree).not.toBeNull();
    expect(within(tree as HTMLElement).getByText("bestdeals.tn.demo")).toHaveAttribute(
      "dir",
      "ltr",
    );
    expect(within(tree as HTMLElement).getByText("bestdeals.demo")).toHaveAttribute("dir", "ltr");

    // The URL alone is the isolate (shown decoded); "· faits seulement" is a sentence of the
    // page and follows its direction, in its own element so the URL's ellipsis never eats it.
    const permalink = container.querySelector("[data-slot='permalink']");
    expect(permalink).toHaveAttribute("dir", "ltr");
    expect(permalink).toHaveTextContent(/\?q=tiktok\.com\/@bestdeals\.tn\.demo$/);
    expect(permalink).not.toHaveTextContent("faits seulement");
    expect(screen.getByText(/faits seulement/)).not.toHaveAttribute("dir");
    expect(screen.getByText("scan #k7p2q · 12:34:56")).toHaveAttribute("dir", "ltr");
  });

  it("phone card: the handle", () => {
    renderRtl(
      <ConsoleReportCompact
        view={mapLookup(CORROBORATED)}
        input="tiktok.com/@bestdeals.tn.demo"
        platform={null}
      />,
    );
    expect(screen.getByText("tiktok: @bestdeals.tn.demo")).toHaveAttribute("dir", "ltr");
  });
});
