import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import fr from "../../../../messages/fr.json";
import type { PickableFile } from "../api";
import { ProofPicker } from "../components/ProofPicker";

const calls = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/disputes/new",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  };
});

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: { ...actual.api, GET: calls.get },
    useReference: () => ({ status: "ready", data: null, error: null, reload: vi.fn() }),
  };
});

const ok = <T,>(data: T) =>
  Promise.resolve({ data, response: new Response(null, { status: 200 }) });

function kept(id: string, kind: string, purchase: string, order: string | null = null) {
  return {
    id,
    purchase_id: purchase,
    side: "buyer",
    evidence: {
      id: `ev-${id}`,
      kind,
      mime: kind === "unboxing_video" ? "video/webm" : "image/jpeg",
      size_bytes: 1000,
      status: "uploaded",
      strength_level: kind === "unboxing_video" ? 2 : 1,
      reused_elsewhere: false,
      uploaded_at: "2026-10-10T10:00:00Z",
      processing_status: "done",
      viewable: true,
      shared_with_other_party: false,
      video: null,
    },
    view_url: null,
    kept_at: "2026-10-10T10:00:00Z",
    captured_in_app: kind === "unboxing_video",
    usable: true,
    in_claim: null,
    rating: null,
    recording:
      kind === "unboxing_video"
        ? {
            purpose: "unboxing",
            started_at: "2026-10-10T10:00:00Z",
            stopped_at: "2026-10-10T10:00:42Z",
            seconds: 42,
            sha256: "ab".repeat(32),
            fits: null,
          }
        : null,
    purchase: {
      id: purchase,
      side: "buyer",
      order: order
        ? { id: order, reference: "ORD-7F3K9Q", source: "market", status: "shipped" }
        : null,
      store: { profile_id: null, name: "Robes Lina", slug: null, url: null, platform: null },
      store_url: null,
      purchased_on: "2026-10-01",
      label: null,
    },
  } as unknown as PickableFile;
}

beforeEach(() => calls.get.mockReset());
afterEach(cleanup);

function renderPicker(props: Partial<Parameters<typeof ProofPicker>[0]> = {}) {
  const onPick = vi.fn();
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <ProofPicker open onOpenChange={vi.fn()} onPick={onPick} {...props} />
    </NextIntlClientProvider>,
  );
  return onPick;
}

describe("ProofPicker", () => {
  it("offers the kept files grouped by purchase and sends the same files back", async () => {
    calls.get.mockReturnValue(
      ok([kept("a", "chat_screenshot", "p1"), kept("b", "unboxing_video", "p2", "o2")]),
    );
    const onPick = renderPicker({ orderId: "o2" });
    const tiles = await screen.findAllByTestId("proof-pick");
    expect(tiles).toHaveLength(2);
    // the claim's order comes first; the recording says it was filmed here, at level 2
    expect(screen.getAllByRole("heading", { level: 3 })[0]).toHaveTextContent("ORD-7F3K9Q");
    expect(screen.getByTestId("proof-captured")).toBeInTheDocument();
    expect(screen.getAllByTestId("proof-level")[0]).toHaveTextContent("Niveau 2");

    const add = screen.getByTestId("proof-picker-add");
    expect(add).toBeDisabled();
    fireEvent.click(tiles[1]);
    expect(tiles[1]).toHaveAttribute("aria-checked", "true");
    expect(add).toHaveTextContent("Ajouter 1 fichier");
    fireEvent.click(add);
    expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ id: "a" })]);

    const query = calls.get.mock.calls[0][1].params.query;
    expect(query.usable).toBe(true);
  });

  it("asks only for the kinds a proof of purchase takes, one file at a time", async () => {
    calls.get.mockReturnValue(
      ok([kept("a", "purchase_receipt", "p1"), kept("c", "delivery_slip", "p1")]),
    );
    renderPicker({ kinds: ["purchase_receipt", "delivery_slip"], images: true, max: 1 });
    const tiles = await screen.findAllByTestId("proof-pick");
    fireEvent.click(tiles[0]);
    fireEvent.click(tiles[1]);
    expect(tiles[0]).toHaveAttribute("aria-checked", "false");
    expect(tiles[1]).toHaveAttribute("aria-checked", "true");
    const query = calls.get.mock.calls[0][1].params.query;
    expect(query).toMatchObject({ kinds: ["purchase_receipt", "delivery_slip"], images: true });
  });

  it("says when nothing can be added, and leaves out what the form already has", async () => {
    calls.get.mockReturnValue(ok([kept("a", "chat_screenshot", "p1")]));
    renderPicker({ exclude: ["ev-a"] });
    await waitFor(() => expect(screen.getByTestId("proof-picker-empty")).toBeInTheDocument());
    expect(screen.getByRole("link", { name: /Ouvrir Mes preuves/ })).toHaveAttribute(
      "href",
      "/proofs",
    );
  });
});
