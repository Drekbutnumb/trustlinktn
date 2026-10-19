// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";

import fr from "../../../../messages/fr.json";
import {
  getBasket,
  getCatalogueReference,
  getProduct,
  getStoreReference,
  placeOrder,
} from "../api";
import { CheckoutScreen } from "../components/CheckoutScreen";

const router = { push: vi.fn(), replace: vi.fn() };

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("store=s-1"),
}));

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/checkout",
  useRouter: () => router,
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/auth/guard", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  getBasket: vi.fn(),
  getStoreReference: vi.fn(),
  getCatalogueReference: vi.fn(),
  getProduct: vi.fn(),
  getStoreProducts: vi.fn(() => Promise.resolve([])),
  getStorePage: vi.fn(() => Promise.resolve({ shop: null })),
  placeOrder: vi.fn(),
}));

const NAMES = { fr: "Sfax", ar: "صفاقس", en: "Sfax" };

const BASKET = {
  phone_masked: "•• ••• 101",
  groups: [
    {
      store: { profile_id: "s-1", name: "Chic Store", slug: "chic-store" },
      lines: [
        {
          id: "l1",
          quantity: 2,
          missing_options: [],
          in_stock: true,
          options: { size: "m" },
          line_total: "100",
          product: { id: "p1", name: "Robe lin", photo: null, category_code: "fashion" },
        },
      ],
      modes: [{ code: "carrier", fee: "7", delivered: true, delay_days: 2 }],
      subtotal: "100",
      blocked: null,
    },
  ],
};

function page() {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <CheckoutScreen />
    </NextIntlClientProvider>,
  );
}

const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } });

beforeEach(() => {
  vi.mocked(getBasket).mockResolvedValue(BASKET as never);
  vi.mocked(getStoreReference).mockResolvedValue({
    governorates: [{ code: "sfax", name: NAMES }],
  } as never);
  vi.mocked(getCatalogueReference).mockResolvedValue({ option_axes: [] } as never);
  vi.mocked(getProduct).mockResolvedValue({ store: { tier: "no_reports" }, axes: [] } as never);
  vi.mocked(placeOrder).mockResolvedValue({
    id: "o-9",
    reference: "ORD-9",
    status: "pending_confirmation",
  } as never);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the ordering page", () => {
  it("walks the four steps and places the order the backend expects", async () => {
    page();
    const next = await screen.findByTestId("checkout-next");
    expect(screen.getByTestId("checkout-governorate")).toBeInTheDocument();
    expect(next).toBeDisabled();
    expect(screen.getByTestId("checkout-missing")).toBeInTheDocument();
    expect(screen.getByTestId("order-slip")).toHaveTextContent("107");

    type("checkout-governorate", "sfax");
    type("checkout-city", "Sakiet Ezzit");
    type("checkout-address", "route de Tunis, km 4");
    type("checkout-recipient", "Amira B.");
    await waitFor(() => expect(screen.getByTestId("checkout-next")).toBeEnabled());
    fireEvent.click(screen.getByTestId("checkout-next"));

    fireEvent.click(await screen.findByTestId("checkout-consent"));
    fireEvent.click(screen.getByTestId("checkout-next"));

    const confirm = await screen.findByTestId("checkout-confirm");
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByTestId("checkout-commitment"));
    await waitFor(() => expect(screen.getByTestId("checkout-confirm")).toBeEnabled());
    fireEvent.click(screen.getByTestId("checkout-confirm"));

    expect(await screen.findByTestId("checkout-done")).toBeInTheDocument();
    expect(placeOrder).toHaveBeenCalledWith({
      store_profile_id: "s-1",
      lines: [{ product_id: "p1", options: { size: "m" }, quantity: 2 }],
      delivery: {
        mode: "carrier",
        governorate: "sfax",
        city: "Sakiet Ezzit",
        address: "route de Tunis, km 4",
        recipient: "Amira B.",
        phone2: null,
        note: null,
      },
      consent: true,
      commitment: true,
      basket_line_ids: ["l1"],
    });
    expect(screen.getByTestId("order-slip")).toHaveTextContent("ORD-9");
  });

  it("says why a store cannot take a first order yet", async () => {
    vi.mocked(getBasket).mockResolvedValue({
      ...BASKET,
      groups: [{ ...BASKET.groups[0], blocked: "first_order_pending" }],
    } as never);
    page();
    expect(await screen.findByTestId("checkout-blocked")).toBeInTheDocument();
    expect(screen.getByTestId("checkout-next")).toBeDisabled();
  });
});
