import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useRefusalAppeal } from "../appeal";
import { RefusalAppeal } from "../components/RefusalAppeal";
import { renderIntl } from "../components/window/__tests__/fixtures";

vi.mock("../appeal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../appeal")>()),
  useRefusalAppeal: vi.fn(),
}));

const file = vi.fn().mockResolvedValue(undefined);

describe("Faire appel on a refused verification", () => {
  it("offers the appeal next to 'Contacter un modérateur' and sends 20 characters or more", async () => {
    vi.mocked(useRefusalAppeal).mockReturnValue({
      ready: true,
      appealable: true,
      appeal: null,
      file,
    });
    renderIntl(<RefusalAppeal challengeId="c1" place="hero" />);
    fireEvent.click(screen.getByTestId("refusal-appeal-open"));
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "court" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer le recours" }));
    expect(file).not.toHaveBeenCalled();
    const text = "Le code est bien dans la bio depuis hier, capture jointe.";
    fireEvent.change(box, { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer le recours" }));
    await waitFor(() => expect(file).toHaveBeenCalledWith(text));
  });

  it("shows the appeal's state and the answer afterwards", () => {
    vi.mocked(useRefusalAppeal).mockReturnValue({
      ready: true,
      appealable: false,
      appeal: {
        status: "upheld",
        decision_reason: "Le code n'apparaît pas sur la capture.",
        created_at: "2026-10-12T09:00:00Z",
      },
      file,
    });
    renderIntl(<RefusalAppeal challengeId="c1" place="window" />);
    const state = screen.getByTestId("refusal-appeal-state");
    expect(state).toHaveTextContent("le refus reste");
    expect(state).toHaveTextContent("Le code n'apparaît pas sur la capture.");
  });

  it("shows nothing for a refusal that cannot be appealed", () => {
    vi.mocked(useRefusalAppeal).mockReturnValue({
      ready: true,
      appealable: false,
      appeal: null,
      file,
    });
    const { container } = renderIntl(<RefusalAppeal challengeId="c1" place="hero" />);
    expect(container.querySelector("[data-testid^='refusal-appeal']")).toBeNull();
  });
});
