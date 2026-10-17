/**
 * "Ma boutique › Commandes" on the phone, as the website does it now: the private note's flag on a
 * card, the card's next move (`boardMove`: its button and its long-press sheet, then the board read
 * again), "Créer les expéditions" only for what a carrier takes, "Voir plus" in "Tout le carnet",
 * and the buyer report's rows in "Commande hors Marché" (facts only, watermarked).
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { NewOrderSheet } from "../components/orders/NewOrderSheet";
import { OrderCard } from "../components/orders/OrderCard";
import { StoreOrdersScreen } from "../components/orders/StoreOrdersScreen";
import * as ordersApi from "../orders/api";
import type { BoardItem } from "../orders/api";

const mockParams: { current: Record<string, string> } = { current: {} };

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams.current,
}));

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  getItem: (key: string) => (key === "tl_locale" ? "fr" : null),
  setItem: () => undefined,
  removeItem: () => undefined,
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual<typeof import("@/lib/api")>("@/lib/api");
  const reference = {
    names: {
      claim_types: { item_not_received: { fr: "Colis non reçu", ar: "", en: "" } },
      claim_outcomes: { refunded: { fr: "remboursé", ar: "", en: "" } },
    },
  };
  return {
    ...actual,
    useReference: () => ({ data: reference, error: null, loading: false, reload: () => undefined }),
  };
});

jest.mock("../orders/api", () => ({
  getBoard: jest.fn(),
  listStore: jest.fn(),
  storeAction: jest.fn(),
  confirmMany: jest.fn(),
  packing: jest.fn(),
  whatsappAgain: jest.fn(),
  lookupBuyer: jest.fn(),
  myProducts: jest.fn(),
  createBookOrder: jest.fn(),
  setParcelPhoto: jest.fn(),
  storeCancel: jest.fn(),
  refusedAtDoor: jest.fn(),
  wentWell: jest.fn(),
}));

// the frame (tabs, store chip, tour) has its own tests: here only what it holds
jest.mock("../frame/DashboardFrame", () => {
  const { createElement: h } = jest.requireActual<typeof import("react")>("react");
  const { View: V } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    DashboardFrame: ({
      children,
      footer,
      testID,
    }: {
      children: ReactNode;
      footer?: ReactNode;
      testID?: string;
    }) => h(V, { testID }, children, footer),
  };
});
jest.mock("../frame/head", () => ({ refreshDashboardCounts: jest.fn(() => Promise.resolve()) }));
jest.mock("../hooks", () => ({
  ...jest.requireActual<typeof import("../hooks")>("../hooks"),
  useIsStore: () => true,
}));

type Mock = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const api = ordersApi as unknown as Record<
  "getBoard" | "listStore" | "storeAction" | "lookupBuyer" | "myProducts",
  Mock
>;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function app(children: ReactNode) {
  const store = createAuthStore({ channel: false });
  store.setSession({
    accessToken: "t",
    user: { id: "u1", nickname: "chic", verified_store: true } as AuthUser,
  });
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(
      ThemeProvider,
      null,
      createElement(
        I18nProvider,
        null,
        createElement(
          AuthContext.Provider,
          { value: store },
          createElement(ToastProvider, null, children),
        ),
      ),
    ),
  );
}

const item = (over: Partial<BoardItem>): BoardItem =>
  ({
    id: "o1",
    reference: "TL-1",
    source: "market",
    status: "pending_confirmation",
    status_name: null,
    created_at: "2026-10-16T08:00:00Z",
    buyer: { nickname: "amira" },
    lines_summary: { first_name: "Robe lin", count: 1, photo: null },
    total: "89.000",
    fee: null,
    expected_on: null,
    next_action: null,
    actions: [],
    confirm_by: null,
    tracking_number: null,
    last_event: null,
    unread: 0,
    governorate: null,
    city: "Sousse",
    channel: null,
    parcel_photo: false,
    has_note: false,
    went_well: null,
    buyer_phone_tail: null,
    ...over,
  }) as BoardItem;

function board(columns: Partial<Record<string, BoardItem[]>>) {
  const keys = ["to_confirm", "to_prepare", "with_carrier", "awaiting_buyer", "done"];
  return {
    sources: { all: 0, market: 0, book: 0 },
    governorates: [],
    columns: keys.map((key) => ({
      key,
      count: columns[key]?.length ?? 0,
      items: columns[key] ?? [],
    })),
  };
}

const card = (o: BoardItem, column: string, extra: Record<string, unknown> = {}) =>
  createElement(OrderCard, {
    o,
    column: column as never,
    picked: false,
    onPick: () => undefined,
    busy: false,
    onAct: async (run: () => Promise<unknown>) => {
      await run();
    },
    onMore: () => undefined,
    ...extra,
  });

/** Every word on the screen, for the "never a label" check. */
const allText = () => JSON.stringify(screen.toJSON());

beforeEach(() => {
  mockParams.current = {};
  for (const k of ["getBoard", "listStore", "storeAction", "lookupBuyer", "myProducts"] as const)
    api[k].mockReset();
  api.storeAction.mockResolvedValue({});
  api.myProducts.mockResolvedValue([{ id: "p1", name: "Robe lin", price: "89.000" }]);
});

describe("a card of the board", () => {
  it("flags the store's private note, never its text", async () => {
    await render(app(card(item({ has_note: true }), "to_confirm")));
    expect(screen.getByTestId("board-note-mark")).toBeTruthy();
    expect(screen.getByLabelText("Note privée sur la commande")).toBeTruthy();

    await render(app(card(item({ has_note: false }), "to_confirm")));
    expect(screen.queryByTestId("board-note-mark")).toBeNull();
  });

  it("runs its next move with its button: confirm, ship, or hand over without a carrier", async () => {
    await render(app(card(item({ actions: ["confirm", "decline"] }), "to_confirm")));
    await fireEvent.press(screen.getByTestId("board-confirm"));
    expect(api.storeAction).toHaveBeenCalledWith("o1", "confirm");

    const carrier = item({ status: "confirmed", next_action: "ship", actions: ["ship", "cancel"] });
    await render(app(card(carrier, "to_prepare")));
    expect(screen.getByText("Créer l'expédition")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("board-ship"));
    expect(api.storeAction).toHaveBeenLastCalledWith("o1", "ship");

    // the store's own delivery: no shipment, handed over in person
    const own = item({
      status: "confirmed",
      next_action: "hand_over",
      actions: ["ship", "delivered", "cancel"],
    });
    await render(app(card(own, "to_prepare")));
    expect(screen.queryByTestId("board-ship")).toBeNull();
    expect(screen.getByText("Remis en main propre")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("board-hand-over"));
    expect(api.storeAction).toHaveBeenLastCalledWith("o1", "delivered");
  });

  it("has no move where the buyer has the turn; an order-book card offers WhatsApp again", async () => {
    await render(app(card(item({ source: "book", buyer_phone_tail: "107" }), "to_confirm")));
    expect(screen.queryByTestId("board-confirm")).toBeNull();
    expect(screen.getByTestId("board-whatsapp")).toBeTruthy();
    expect(screen.getByText(/…107/)).toBeTruthy();

    await render(app(card(item({ status: "shipped", actions: ["delivered"] }), "with_carrier")));
    expect(screen.queryByTestId("board-confirm")).toBeNull();
    expect(screen.queryByTestId("board-ship")).toBeNull();
    expect(screen.queryByTestId("board-hand-over")).toBeNull();
  });

  it("opens its sheet on a long press", async () => {
    const onLongPress = jest.fn();
    await render(app(card(item({}), "to_confirm", { onLongPress })));
    await fireEvent(screen.getByTestId("board-card"), "longPress");
    expect(onLongPress).toHaveBeenCalled();
  });
});

describe("the board", () => {
  it("moves a card to its next column from the long-press sheet, then reads the board again", async () => {
    api.getBoard.mockResolvedValue(
      board({ to_confirm: [item({ actions: ["confirm", "decline"], has_note: true })] }),
    );
    await render(app(createElement(StoreOrdersScreen)));
    expect(await screen.findByTestId("store-order-row")).toBeTruthy();
    expect(screen.getByTestId("board-note-mark")).toBeTruthy();

    await fireEvent(screen.getByTestId("board-card"), "longPress");
    expect(screen.getByTestId("card-sheet")).toBeTruthy();
    expect(screen.getByText("La carte passe dans « À préparer ».")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("card-sheet-move"));

    expect(api.storeAction).toHaveBeenCalledWith("o1", "confirm");
    await waitFor(() => expect(api.getBoard).toHaveBeenCalledTimes(2));
  });

  it("creates shipments only for what a carrier takes", async () => {
    const carrier = item({
      id: "c",
      reference: "TL-C",
      status: "confirmed",
      next_action: "ship",
      actions: ["ship", "cancel"],
    });
    const own = item({
      id: "d",
      reference: "TL-D",
      status: "confirmed",
      next_action: "hand_over",
      actions: ["ship", "delivered", "cancel"],
    });
    api.getBoard.mockResolvedValue(board({ to_prepare: [carrier, own] }));
    await render(app(createElement(StoreOrdersScreen)));
    expect(await screen.findAllByTestId("store-order-row")).toHaveLength(2);
    expect(screen.getAllByTestId("board-ship")).toHaveLength(1);
    expect(screen.getAllByTestId("board-hand-over")).toHaveLength(1);

    await fireEvent.press(screen.getByLabelText("Choisir TL-C"));
    await fireEvent.press(screen.getByLabelText("Choisir TL-D"));
    expect(screen.getByTestId("board-bulk")).toBeTruthy();
    expect(screen.getByText("Créer les expéditions · 1")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("bulk-ship"));

    await waitFor(() => expect(api.storeAction).toHaveBeenCalledTimes(1));
    expect(api.storeAction).toHaveBeenCalledWith("c", "ship");
    await waitFor(() => expect(api.getBoard).toHaveBeenCalledTimes(2));
  });
});

describe("Tout le carnet", () => {
  const row = (id: string) => ({
    id,
    reference: `TL-${id}`,
    source: "market",
    status: "confirmed",
    status_name: { fr: "Confirmée", ar: "", en: "" },
    buyer: null,
    lines_summary: { first_name: `Produit ${id}`, count: 1, photo: null },
    total: "40.000",
    next_action: null,
  });
  const counts = { all: 3, to_do: 3, on_the_way: 0, done: 0 };

  it("reads the next page with 'Voir plus' until there is none", async () => {
    mockParams.current = { view: "list" };
    api.listStore
      .mockResolvedValueOnce({
        items: [row("a"), row("b")],
        next_cursor: "cur1",
        counts,
        to_collect: "80",
      })
      .mockResolvedValueOnce({
        items: [row("b"), row("c")],
        next_cursor: null,
        counts,
        to_collect: "80",
      });
    await render(app(createElement(StoreOrdersScreen)));
    expect(await screen.findAllByTestId("store-order-row")).toHaveLength(2);

    await fireEvent.press(screen.getByTestId("store-orders-more"));
    expect(api.listStore).toHaveBeenLastCalledWith({ tab: "to_do", cursor: "cur1" });
    await waitFor(() => expect(screen.getAllByTestId("store-order-row")).toHaveLength(3));
    expect(screen.getByText("Produit c")).toBeTruthy();
    expect(screen.queryByTestId("store-orders-more")).toBeNull();
  });

  it("shows no 'Voir plus' on a single page", async () => {
    mockParams.current = { view: "list" };
    api.listStore.mockResolvedValue({
      items: [row("a")],
      next_cursor: null,
      counts,
      to_collect: "40",
    });
    await render(app(createElement(StoreOrdersScreen)));
    expect(await screen.findAllByTestId("store-order-row")).toHaveLength(1);
    expect(screen.queryByTestId("store-orders-more")).toBeNull();
  });

  it("names an order-book buyer by the last digits of the number typed, a Marché one by nickname", async () => {
    mockParams.current = { view: "list" };
    api.listStore.mockResolvedValue({
      items: [
        { ...row("a"), source: "book", buyer: null, buyer_phone_tail: "103" },
        { ...row("b"), buyer: { nickname: "amira" }, buyer_phone_tail: null },
      ],
      next_cursor: null,
      counts,
      to_collect: "80",
    });
    await render(app(createElement(StoreOrdersScreen)));
    expect(await screen.findAllByTestId("store-order-row")).toHaveLength(2);
    expect(screen.getByText(/TL-a · carnet · …103/)).toBeTruthy();
    expect(screen.getByText(/TL-b · Marché · @amira/)).toBeTruthy();
  });
});

describe("Commande hors Marché", () => {
  const sheet = () =>
    createElement(NewOrderSheet, {
      open: true,
      onClose: () => undefined,
      onCreated: () => undefined,
    });
  const check = async () => {
    await fireEvent.changeText(screen.getByTestId("new-order-phone"), "22 333 444");
    await fireEvent.press(screen.getByTestId("new-order-check-button"));
    return screen.findByTestId("new-order-check");
  };

  it("shows the buyer report's reviewed claims as facts, her finished orders and the watermark", async () => {
    api.lookupBuyer.mockResolvedValue({
      buyer_report: {
        reported: true,
        total: 2,
        distinct_stores: 2,
        tier: "several",
        orders_delivered_confirmed: 2,
        stores_delivered: 1,
        watermark: "LK-7F3A",
        items: [
          {
            month: "2026-09",
            type: "item_not_received",
            status: "unanswered",
            outcome: null,
            buyer_replied: false,
          },
          {
            month: "2026-07",
            type: "unclassified",
            status: "resolved_by_agreement",
            outcome: "refunded",
            buyer_replied: true,
          },
        ],
      },
    });
    await render(app(sheet()));
    await check();
    expect(api.lookupBuyer).toHaveBeenCalledWith("22 333 444");
    expect(screen.getByTestId("new-order-report")).toBeTruthy();
    expect(screen.getAllByTestId("new-order-report-row")).toHaveLength(2);
    expect(screen.getByText("2 signalements revus · 2 boutiques différentes")).toBeTruthy();
    expect(screen.getByText("Colis non reçu")).toBeTruthy();
    expect(screen.getByText("type à classer")).toBeTruthy();
    expect(screen.getByText("resté sans réponse")).toBeTruthy();
    expect(screen.getByText("réglé entre les deux parties · issue : remboursé")).toBeTruthy();
    expect(screen.getByText("sans réponse de l'acheteur")).toBeTruthy();
    expect(screen.getByText("l'acheteur a répondu")).toBeTruthy();
    expect(screen.getAllByText(/2026/)).toHaveLength(2);
    expect(screen.getByText("Commandes reçues et confirmées : 2 · 1 boutique")).toBeTruthy();
    expect(
      screen.getByText("Copie n° LK-7F3A · consultation enregistrée à votre nom"),
    ).toBeTruthy();
    expect(screen.queryByText("Aucun signalement revu sur ce numéro")).toBeNull();
    expect(allText()).not.toMatch(/arnaqu|escroc|fraud|coupable/i);
  });

  it("says nothing reviewed for a clean number, still with her orders and the watermark", async () => {
    api.lookupBuyer.mockResolvedValue({
      buyer_report: {
        reported: false,
        total: 0,
        distinct_stores: 0,
        tier: "none",
        orders_delivered_confirmed: 4,
        stores_delivered: 2,
        watermark: "LK-0001",
        items: [],
      },
    });
    await render(app(sheet()));
    await check();
    expect(screen.getByText("Aucun signalement revu sur ce numéro")).toBeTruthy();
    expect(screen.queryByTestId("new-order-report")).toBeNull();
    expect(screen.getByText("Commandes reçues et confirmées : 4 · 2 boutiques")).toBeTruthy();
    expect(screen.getByTestId("new-order-watermark")).toBeTruthy();
  });

  it("says when the check did not go through", async () => {
    api.lookupBuyer.mockRejectedValue(new Error("network"));
    await render(app(sheet()));
    await check();
    expect(screen.getByText("La vérification n'a pas abouti.")).toBeTruthy();
    expect(screen.queryByTestId("new-order-watermark")).toBeNull();
  });
});
