import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fail, ok, REFERENCE } from "./fixtures";
import fr from "../../../../messages/fr.json";
import { receiptKinds, ReceiptWindow } from "../components/ReceiptWindow";

const calls = vi.hoisted(() => ({ post: vi.fn(), upload: vi.fn() }));

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/check",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  };
});

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: { ...actual.api, POST: calls.post },
    useReference: () => ({ status: "ready", data: REFERENCE, error: null, reload: vi.fn() }),
  };
});

vi.mock("@/lib/api/uploads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/uploads")>()),
  uploadEvidence: calls.upload,
}));

beforeEach(() => {
  calls.post.mockReset();
  calls.upload.mockReset();
  calls.upload.mockResolvedValue({ id: "ev-1", status: "uploaded" });
});
afterEach(cleanup);

function renderWindow(known = true) {
  const onOpenChange = vi.fn();
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <ReceiptWindow
        open
        onOpenChange={onOpenChange}
        input="instagram.com/chic.store.demo"
        storeName="Chic Store"
        known={known}
      />
    </NextIntlClientProvider>,
  );
  return onOpenChange;
}

function fillIn() {
  const file = new File([new Uint8Array([1, 2, 3])], "recu.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByTestId("receipt-file"), { target: { files: [file] } });
  for (const name of ["Conforme à l'annonce", "Délai de livraison", "Communication", "Emballage"]) {
    const group = screen.getByRole("radiogroup", { name });
    fireEvent.click(group.querySelectorAll("button")[3]); // 4 sur 5
  }
}

describe("ReceiptWindow", () => {
  it("the kinds come from the reference (the backend's setting), active ones only", () => {
    expect(receiptKinds(REFERENCE)).toEqual(["purchase_receipt", "delivery_slip"]);
    expect(receiptKinds(null)).toContain("parcel_label");
  });

  it("sends the receipt with the four marks; it waits for a moderator", async () => {
    calls.post.mockReturnValue(
      ok({ id: "r1", status: "pending", proof_type: "receipt_photo", shape: "criteria" }),
    );
    renderWindow();
    const send = screen.getByRole("button", { name: "Envoyer la preuve" });
    expect(send).toHaveAttribute("aria-disabled", "true");
    fillIn();
    expect(send).toHaveAttribute("aria-disabled", "false");
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByTestId("receipt-pending")).toBeInTheDocument());
    expect(screen.getByText("En attente d'un modérateur")).toBeInTheDocument();
    expect(calls.upload).toHaveBeenCalledWith(
      expect.any(File),
      expect.objectContaining({ kind: "purchase_receipt" }),
    );
    expect(calls.post).toHaveBeenCalledWith("/api/v1/ratings", {
      body: {
        store_url: "instagram.com/chic.store.demo",
        evidence_id: "ev-1",
        matches_photos: 4,
        delivery_time: 4,
        communication: 4,
        packaging: 4,
        comment: null,
      },
    });
  });

  it("a receipt already used says so, in facts", async () => {
    calls.post.mockReturnValue(fail(422, "receipt_reused"));
    renderWindow();
    fillIn();
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la preuve" }));
    expect(await screen.findByTestId("receipt-error")).toHaveTextContent(
      /Ce fichier a déjà servi pour une note/,
    );
  });

  it("one's own store", async () => {
    calls.post.mockReturnValue(fail(403, "own_store"));
    renderWindow();
    fillIn();
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la preuve" }));
    expect(await screen.findByTestId("receipt-error")).toHaveTextContent(
      "Vous ne pouvez pas noter votre propre boutique.",
    );
  });

  it("a store not on record: no form, a claim instead", () => {
    renderWindow(false);
    expect(screen.queryByRole("button", { name: "Envoyer la preuve" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Déposer une réclamation" })).toHaveAttribute(
      "href",
      "/disputes/new?about=store",
    );
  });
});
