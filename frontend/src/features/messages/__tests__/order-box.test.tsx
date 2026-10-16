import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

import fr from "../../../../messages/fr.json";
import { OrderMessageBox, type OrderConversationRef } from "../components/OrderMessageBox";
import { guardsOf } from "../rules";

const calls = vi.hoisted(() => ({
  open: vi.fn(),
  send: vi.fn(),
  check: vi.fn(),
}));

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    openOrderConversation: calls.open,
    sendMessage: calls.send,
    checkDraft: calls.check,
  };
});

beforeEach(() => {
  calls.open.mockReset().mockResolvedValue({ id: "conv-new" });
  calls.send.mockReset();
  calls.check.mockReset().mockResolvedValue({ label_words: [] });
});
afterEach(cleanup);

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

function box(
  conversation: OrderConversationRef | null,
  side: "buyer" | "store" = "buyer",
  onSent = vi.fn(),
) {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <OrderMessageBox
        orderId="order-1"
        side={side}
        conversation={conversation}
        placeholder="Un message à la boutique, sur cette commande."
        hint="On s'écrit seulement autour de cette commande."
        onSent={onSent}
      />
    </NextIntlClientProvider>,
  );
  return onSent;
}

describe("the composer's hints (one rule for Messages and the order page)", () => {
  it("holds back a label word, warns of a number, warns a store asking to be paid first", () => {
    expect(guardsOf("Bonjour", "buyer", false)).toEqual([]);
    expect(guardsOf("mot", "buyer", true)).toEqual([{ key: "guardLabel", tone: "block" }]);
    expect(guardsOf("appelez le 22 123 456", "buyer", false)).toEqual([
      { key: "guardNumberBuyer", tone: "warn" },
    ]);
    expect(guardsOf("appelez le 22 123 456", "store", false)).toEqual([
      { key: "guardNumberStore", tone: "warn" },
    ]);
    expect(guardsOf("une avance par D17 svp", "store", false)).toEqual([
      { key: "guardPayFirst", tone: "warn" },
    ]);
    // a buyer writing those words is not asking to be paid
    expect(guardsOf("une avance par D17 ?", "buyer", false)).toEqual([]);
  });
});

describe("the message box inside an order", () => {
  it("opens the order's conversation with the first message, then sends it", async () => {
    calls.send.mockResolvedValue(MESSAGE);
    const onSent = box(null);
    const field = screen.getByTestId("order-message-input");
    const send = screen.getByTestId("order-message-send");
    expect(send).toBeDisabled();
    fireEvent.change(field, { target: { value: "  Bonjour  " } });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(MESSAGE, "conv-new"));
    expect(calls.open).toHaveBeenCalledWith("order-1");
    expect(calls.send).toHaveBeenCalledWith("conv-new", { body: "Bonjour", media_id: undefined });
    expect(field).toHaveValue("");
  });

  it("writes in the conversation that exists, Ctrl+Entrée sends", async () => {
    calls.send.mockResolvedValue(MESSAGE);
    const onSent = box({ id: "conv-1", closed: false, can_write: true });
    const field = screen.getByTestId("order-message-input");
    fireEvent.change(field, { target: { value: "Merci" } });
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(MESSAGE, "conv-1"));
    expect(calls.open).not.toHaveBeenCalled();
  });

  it("says a number will be masked, and holds back a label word", async () => {
    box(null, "store");
    const field = screen.getByTestId("order-message-input");
    fireEvent.change(field, { target: { value: "Appelez-moi au 22 123 456" } });
    expect(screen.getByText(/Le numéro sera masqué/)).toBeInTheDocument();

    calls.check.mockResolvedValue({ label_words: ["mot"] });
    fireEvent.change(field, { target: { value: "un mot qui juge" } });
    await waitFor(() => expect(screen.getByText(/Ce mot est une étiquette/)).toBeInTheDocument());
    expect(screen.getByTestId("order-message-send")).toBeDisabled();
  });

  it("keeps the words when the server holds the message back", async () => {
    calls.send.mockRejectedValue(
      new ApiError({ status: 422, code: "accusation_not_allowed", message: "label" }),
    );
    const onSent = box({ id: "conv-1", closed: false, can_write: true });
    const field = screen.getByTestId("order-message-input");
    fireEvent.change(field, { target: { value: "texte" } });
    fireEvent.click(screen.getByTestId("order-message-send"));
    await waitFor(() => expect(screen.getByText(/Ce mot est une étiquette/)).toBeInTheDocument());
    expect(field).toHaveValue("texte");
    expect(onSent).not.toHaveBeenCalled();
  });

  it("shows a closed conversation as closed, readable, without a field", () => {
    box({ id: "conv-1", closed: true, can_write: false, closes_at: "2026-10-01T10:00:00Z" });
    expect(screen.getByTestId("order-conversation-closed")).toHaveTextContent(
      "Conversation fermée le 01/10.",
    );
    expect(screen.queryByTestId("order-message-input")).not.toBeInTheDocument();
  });

  it("turns closed when the server says it closed meanwhile", async () => {
    calls.send.mockRejectedValue(
      new ApiError({ status: 409, code: "conversation_closed", message: "closed" }),
    );
    box({ id: "conv-1", closed: false, can_write: true });
    fireEvent.change(screen.getByTestId("order-message-input"), { target: { value: "Bonjour" } });
    fireEvent.click(screen.getByTestId("order-message-send"));
    await waitFor(() =>
      expect(screen.getByTestId("order-conversation-closed")).toHaveTextContent(
        "Cette conversation est fermée.",
      ),
    );
  });
});
