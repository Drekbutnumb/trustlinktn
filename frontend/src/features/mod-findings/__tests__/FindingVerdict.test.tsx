// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { ApiError } from "@/lib/api";

import fr from "../../../../messages/fr.json";
import { listVerdicts, putVerdict, type FindingVerdictRow } from "../api";
import { checkFinding } from "../data";
import { FindingVerdict } from "../index";

vi.mock("../api", () => ({ listVerdicts: vi.fn(), putVerdict: vi.fn(), getPrecision: vi.fn() }));

const list = vi.mocked(listVerdicts);
const put = vi.mocked(putVerdict);

const judged = (code: string, verdict: FindingVerdictRow["verdict"]): FindingVerdictRow => ({
  finding: { source: "check", section: "checks", code, cites: [], text: null },
  kind: code,
  verdict,
  by_me: true,
  at: "2026-10-19T10:00:00Z",
});

function show(claimId: string, code: string) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <FindingVerdict claimId={claimId} finding={checkFinding(code)} />
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FindingVerdict", () => {
  it("shows the saved verdict, sends a new one and takes it back", async () => {
    list.mockResolvedValue([judged("dates_consistent", "right")]);
    put.mockImplementation(async (_id, finding, verdict) => ({
      ...judged(finding.code ?? "", verdict),
    }));
    show("claim-1", "dates_consistent");
    const right = screen.getByRole("button", { name: /Juste/ });
    const wrong = screen.getByRole("button", { name: /Faux/ });
    await waitFor(() => expect(right).toHaveAttribute("aria-pressed", "true"));

    fireEvent.click(wrong);
    await waitFor(() => expect(wrong).toHaveAttribute("aria-pressed", "true"));
    expect(right).toHaveAttribute("aria-pressed", "false");
    expect(put).toHaveBeenLastCalledWith("claim-1", checkFinding("dates_consistent"), "wrong");

    await waitFor(() => expect(wrong).toBeEnabled());
    fireEvent.click(wrong);
    await waitFor(() => expect(wrong).toHaveAttribute("aria-pressed", "false"));
    expect(put).toHaveBeenLastCalledWith("claim-1", checkFinding("dates_consistent"), "cleared");
  });

  it("puts the verdict back when the server refuses it", async () => {
    list.mockResolvedValue([]);
    put.mockRejectedValue(
      new ApiError({ status: 404, code: "finding_not_found", message: "gone" }),
    );
    show("claim-2", "amount_in_evidence");
    const right = screen.getByRole("button", { name: /Juste/ });
    await waitFor(() => expect(right).toBeEnabled());
    fireEvent.click(right);
    await waitFor(() => expect(put).toHaveBeenCalled());
    await waitFor(() => expect(right).toHaveAttribute("aria-pressed", "false"));
  });

  it("is hidden when the AI module is not there", async () => {
    list.mockRejectedValue(new ApiError({ status: 404, code: "not_found", message: "no" }));
    show("claim-3", "target_in_evidence");
    await waitFor(() => expect(screen.queryByTestId("finding-verdict")).toBeNull());
  });
});
