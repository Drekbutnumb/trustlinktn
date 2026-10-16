/**
 * The message box inside an order on the phone (the website's order-box tests): the first message
 * opens the order's conversation, a later one goes to the conversation that exists, a number is
 * said to be masked, a label word holds the message back (the live check, then the server's
 * `accusation_not_allowed`), a closed conversation stays closed and readable, and one the server
 * closed meanwhile turns closed.
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ApiError } from "@/lib/api";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import * as webApi from "../web/api";
import { OrderMessageBox, type OrderConversationRef } from "../components/OrderMessageBox";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  getItem: (key: string) => (key === "tl_locale" ? "fr" : null),
  setItem: () => undefined,
  removeItem: () => undefined,
}));

jest.mock("../web/api", () => ({
  ...jest.requireActual<typeof import("../web/api")>("../web/api"),
  openOrderConversation: jest.fn(),
  sendMessage: jest.fn(),
  checkDraft: jest.fn(),
}));

type Mock = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const api = webApi as unknown as Record<
  "openOrderConversation" | "sendMessage" | "checkDraft",
  Mock
>;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function wrap(children: ReactNode) {
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(ThemeProvider, null, createElement(I18nProvider, null, children)),
  );
}

const MESSAGE = {
  type: "message" as const,
  id: "m1",
  side: "buyer",
  mine: true,
  body: "Bonjour",
  photo: null,
  at: "2026-10-16T10:00:00Z",
  masked: false,
  pay_first: false,
  seen: false,
  removed: false,
};

async function box(
  conversation: OrderConversationRef | null,
  side: "buyer" | "store" = "buyer",
  onSent = jest.fn(),
) {
  await render(
    wrap(
      createElement(OrderMessageBox, {
        orderId: "order-1",
        side,
        conversation,
        placeholder: "Un message à la boutique, sur cette commande.",
        hint: "On s'écrit seulement autour de cette commande.",
        onSent,
      }),
    ),
  );
  return onSent;
}

beforeEach(() => {
  api.openOrderConversation.mockReset().mockResolvedValue({ id: "conv-new" });
  api.sendMessage.mockReset();
  api.checkDraft.mockReset().mockResolvedValue({ label_words: [] });
});

describe("the message box inside an order", () => {
  it("opens the order's conversation with the first message, then sends it", async () => {
    api.sendMessage.mockResolvedValue(MESSAGE);
    const onSent = await box(null);
    const field = screen.getByTestId("order-message-input");
    expect(screen.getByTestId("order-message-send")).toBeDisabled();
    await fireEvent.changeText(field, "  Bonjour  ");
    expect(screen.getByTestId("order-message-send")).not.toBeDisabled();
    await fireEvent.press(screen.getByTestId("order-message-send"));
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(MESSAGE, "conv-new"));
    expect(api.openOrderConversation).toHaveBeenCalledWith("order-1");
    expect(api.sendMessage).toHaveBeenCalledWith("conv-new", {
      body: "Bonjour",
      media_id: undefined,
    });
    expect(screen.getByTestId("order-message-input").props.value).toBe("");
  });

  it("writes in the conversation that exists", async () => {
    api.sendMessage.mockResolvedValue(MESSAGE);
    const onSent = await box({ id: "conv-1", closed: false, can_write: true });
    await fireEvent.changeText(screen.getByTestId("order-message-input"), "Merci");
    await fireEvent.press(screen.getByTestId("order-message-send"));
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(MESSAGE, "conv-1"));
    expect(api.openOrderConversation).not.toHaveBeenCalled();
  });

  it("says a number will be masked, warns a store asking to be paid first, holds a label word", async () => {
    await box(null, "store");
    const field = screen.getByTestId("order-message-input");
    await fireEvent.changeText(field, "Appelez-moi au 22 123 456");
    expect(screen.getByText(/Le numéro sera masqué : celui de l'acheteur/)).toBeTruthy();
    await fireEvent.changeText(field, "Une avance par D17 svp");
    expect(screen.getByText(/Vous demandez un paiement à l'avance/)).toBeTruthy();

    api.checkDraft.mockResolvedValue({ label_words: ["mot"] });
    await fireEvent.changeText(field, "un mot qui juge");
    expect(await screen.findByText(/Ce mot est une étiquette/)).toBeTruthy();
    expect(screen.getByTestId("order-message-send")).toBeDisabled();
    expect(api.checkDraft).toHaveBeenCalledWith("un mot qui juge", expect.anything());
  });

  it("keeps the words when the server holds the message back", async () => {
    api.sendMessage.mockRejectedValue(
      new ApiError({ status: 422, code: "accusation_not_allowed", message: "label" }),
    );
    const onSent = await box({ id: "conv-1", closed: false, can_write: true });
    await fireEvent.changeText(screen.getByTestId("order-message-input"), "texte");
    await fireEvent.press(screen.getByTestId("order-message-send"));
    expect(await screen.findByText(/Ce mot est une étiquette/)).toBeTruthy();
    expect(screen.getByTestId("order-message-input").props.value).toBe("texte");
    expect(onSent).not.toHaveBeenCalled();
  });

  it("shows a closed conversation as closed, readable, without a field", async () => {
    await box({ id: "conv-1", closed: true, can_write: false, closes_at: "2026-10-01T10:00:00Z" });
    expect(screen.getByTestId("order-conversation-closed")).toBeTruthy();
    expect(screen.getByText(/Conversation fermée le 01\/10\./)).toBeTruthy();
    expect(screen.queryByTestId("order-message-input")).toBeNull();
  });

  it("turns closed when the server says it closed meanwhile", async () => {
    api.sendMessage.mockRejectedValue(
      new ApiError({ status: 409, code: "conversation_closed", message: "closed" }),
    );
    await box({ id: "conv-1", closed: false, can_write: true });
    await fireEvent.changeText(screen.getByTestId("order-message-input"), "Bonjour");
    await fireEvent.press(screen.getByTestId("order-message-send"));
    expect(await screen.findByTestId("order-conversation-closed")).toBeTruthy();
    expect(screen.getByText(/Cette conversation est fermée\./)).toBeTruthy();
  });
});
