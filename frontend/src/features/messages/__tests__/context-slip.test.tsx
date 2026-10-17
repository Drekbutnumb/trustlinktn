import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { storeOrderHref } from "@/lib/routes";

import fr from "../../../../messages/fr.json";
import { ContextColumn } from "../components/ContextColumn";

const calls = vi.hoisted(() => ({ show: vi.fn() }));

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return { ...actual, showContact: calls.show };
});

beforeEach(() => {
  calls.show
    .mockReset()
    .mockImplementation(async (_id: string, field: string) =>
      field === "phone" ? { value: "+21623510102" } : { value: "Route de Tunis km 4, Sfax" },
    );
});
afterEach(cleanup);

/** A store's side of an order conversation, as `GET /me/conversations/{id}` gives it. */
const CONVERSATION = {
  id: "conv-1",
  side: "store",
  closed: false,
  other: { kind: "buyer", name: "amira", slug: null, verification_kind: null },
  order: {
    id: "order-1",
    reference: "ORD-ABC123",
    status: "confirmed",
    lines: [{ name: "Sac cuir camel", options: { colour: "camel" } }],
    subtotal: "120.000",
    fee: "7.000",
    total: "127.000",
    delivery: { city: "Sfax", governorate: "sfax" },
    steps: [],
  },
  product: null,
  store_facts: null,
  buyer_record: null,
};

function slip() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <ContextColumn conversation={CONVERSATION as never} isStore />
    </NextIntlClientProvider>,
  );
}

describe("the order slip of a store's conversation", () => {
  it("shows the buyer's phone like the order page: grouped, left to right on /ar too", async () => {
    slip();
    fireEvent.click(screen.getByTestId("conversation-contact"));
    const phone = await screen.findByText("+216 23 510 102");
    expect(phone.tagName).toBe("BDI");
    expect(phone).toHaveAttribute("dir", "ltr");
    expect(screen.queryByText("+21623510102")).toBeNull(); // never the raw E.164
    expect(calls.show).toHaveBeenCalledWith("order-1", "phone");
  });

  it("opens the order on the store's side through the one route helper", () => {
    slip();
    const link = screen.getByRole("link", { name: /voir la commande|confirmer/i });
    expect(link.getAttribute("href")).toContain(storeOrderHref("order-1"));
  });
});
