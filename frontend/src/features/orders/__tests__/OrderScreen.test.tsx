// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";

import fr from "../../../../messages/fr.json";
import { getMine, getStore, getStoreFacts, storeAction } from "../api";
import { OrderScreen } from "../components/OrderScreen";

const params = { value: "" };
const push = vi.fn();
const router = { push, replace: vi.fn() };

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(params.value),
}));

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/orders/o-1",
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

vi.mock("@/features/shell", () => ({
  AppPage: ({
    children,
    titleExtra,
    aside,
  }: {
    children?: ReactNode;
    titleExtra?: ReactNode;
    aside?: ReactNode;
  }) => (
    <div>
      {titleExtra}
      {children}
      <aside data-testid="aside">{aside}</aside>
    </div>
  ),
}));

vi.mock("@/features/messages", () => ({
  ORDER_MESSAGE_FIELD_ID: "order-message",
  OrderMessageBox: () => null,
  PayFirstNote: () => null,
}));

vi.mock("@/features/proofs", () => ({ OrderProofs: () => null }));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  useMe: () => ({ me: { verified_store: params.value === "as=store" } }),
}));

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  getMine: vi.fn(),
  getStore: vi.fn(),
  getStoreFacts: vi.fn(),
  storeAction: vi.fn(),
  orderThread: vi.fn(() => Promise.resolve({ conversation: null, items: [] })),
}));

const ORDER = {
  id: "o-1",
  reference: "ORD-7Q2K",
  status: "shipped",
  status_name: { fr: "Expédiée" },
  buyer_answer: null,
  next_action: null,
  can_cancel: false,
  expected_on: "2026-10-21",
  steps: [{ status: "pending_confirmation", at: "2026-10-18T10:00:00Z" }],
  lines: [{ id: "l1", product_id: "p1", name: "Robe lin", quantity: 1, photo: null }],
  total: "57",
  subtotal: "50",
  fee: "7",
  store: { name: "Chic Store", slug: "chic-store" },
  delivery: { city: "Sfax", mode: "carrier" },
  contact_views: [],
  last_message: null,
  how_it_went: null,
  tracking_number: null,
  receipt_number: null,
  another_day: null,
  last_event: null,
};

const FACTS = {
  evidence_state: "no_reports",
  orders: { finished_total: 12 },
  reply_hours: 3.4,
  as_pictured: { answered: 5, yes: 4 },
};

function page() {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <OrderScreen id="o-1" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  params.value = "";
  vi.mocked(getMine).mockResolvedValue(ORDER as never);
  vi.mocked(getStoreFacts).mockResolvedValue(FACTS as never);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("one order, the buyer's view", () => {
  it("shows the cash to prepare, the store's facts and the order's status", async () => {
    page();
    expect(await screen.findByTestId("order-status")).toHaveTextContent("Expédiée");
    expect(screen.getByText("ORD-7Q2K")).toBeInTheDocument();
    const todo = screen.getByTestId("todo");
    expect(todo).toHaveTextContent("57");
    const side = within(screen.getByTestId("aside"));
    expect(await side.findByTestId("store-facts")).toHaveTextContent("12");
    expect(side.getByTestId("store-facts")).toHaveTextContent("4");
    expect(side.getByTestId("my-data")).toHaveTextContent("Sfax");
    expect(screen.getByTestId("another-day")).toBeInTheDocument();
  });

  it("says the order is missing when the API refuses it", async () => {
    vi.mocked(getMine).mockRejectedValue(new Error("nope"));
    page();
    expect(await screen.findByTestId("order-missing")).toBeInTheDocument();
  });
});

describe("one order, the store's view", () => {
  it("confirms a new order and reloads it", async () => {
    params.value = "as=store";
    vi.mocked(getStore).mockResolvedValue({
      ...ORDER,
      status: "pending_confirmation",
      status_name: { fr: "À confirmer" },
      buyer: { nickname: "amira" },
      buyer_record: null,
      contact_open: false,
      actions: ["confirm", "decline"],
    } as never);
    vi.mocked(storeAction).mockResolvedValue({} as never);
    page();
    const confirm = await screen.findByTestId("store-confirm");
    expect(within(screen.getByTestId("aside")).getAllByTestId("buyer-side")[0]).toHaveTextContent(
      "@amira",
    );
    fireEvent.click(confirm);
    await waitFor(() => expect(storeAction).toHaveBeenCalledWith("o-1", "confirm"));
    await waitFor(() => expect(getStore).toHaveBeenCalledTimes(2));
    expect(getMine).not.toHaveBeenCalled();
  });
});
