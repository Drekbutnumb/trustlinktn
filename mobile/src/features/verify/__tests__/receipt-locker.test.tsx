/**
 * "Ajouter une preuve d'achat" with a receipt already kept in "Mes preuves" (the website's
 * ReceiptWindow + FromLocker): picking it replaces a picked photo, the rating goes with its
 * evidence id (no upload), a receipt already used is dropped, and the moderator's wait links to
 * the locker.
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import * as verifyApi from "../api";
import { ReceiptSheet } from "../components/ReceiptSheet";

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

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    useReference: () => ({ data: null, error: null, loading: false, reload: () => undefined }),
    pickFiles: jest.fn(() =>
      Promise.resolve([{ uri: "file:///recu.jpg", fileName: "recu.jpg", mimeType: "image/jpeg" }]),
    ),
    toUploadSource: jest.fn(() =>
      Promise.resolve({ name: "recu.jpg", size: 2 * 1024 * 1024, type: "image/jpeg" }),
    ),
    checkEvidenceFile: jest.fn(() => null),
  };
});

// "Depuis mes preuves" (the proofs feature's own tests cover its sheet): one tap picks a kept receipt
const mockPicked = {
  id: "kf1",
  evidence: { id: "ev-kept", kind: "payment_receipt", mime: "image/jpeg" },
};
jest.mock("@/features/proofs", () => {
  const { createElement: h } = jest.requireActual<typeof import("react")>("react");
  const rn = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    FromLocker: ({
      onPick,
      kinds,
      max,
      images,
    }: {
      onPick: (files: unknown[]) => void;
      kinds?: readonly string[];
      max?: number;
      images?: boolean;
    }) =>
      h(
        rn.Pressable,
        { testID: "from-locker", onPress: () => onPick([mockPicked]) },
        h(rn.Text, null, `locker ${kinds?.length ?? 0} ${max} ${images ? "images" : ""}`),
      ),
  };
});

jest.mock("../api", () => ({
  uploadReceipt: jest.fn(),
  sendRating: jest.fn(),
}));

const api = verifyApi as unknown as Record<
  "uploadReceipt" | "sendRating",
  jest.Mock<(...args: unknown[]) => Promise<unknown>>
>;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function app(children: ReactNode) {
  const store = createAuthStore({ channel: false });
  store.setSession({ accessToken: "t", user: { id: "u1", nickname: "amira" } as AuthUser });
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

const onClose = jest.fn();
const sheet = () =>
  createElement(ReceiptSheet, {
    open: true,
    onClose,
    input: "instagram.com/chic.store.demo",
    storeName: "Chic",
    known: true,
    onFileInstead: () => undefined,
  });

async function marks() {
  for (const c of ["matches_photos", "delivery_time", "communication", "packaging"])
    await fireEvent.press(screen.getByTestId(`receipt-mark-${c}-4`));
}

beforeEach(() => {
  api.uploadReceipt.mockReset();
  api.sendRating.mockReset();
  onClose.mockReset();
  (router.push as jest.Mock).mockReset();
});

describe("a receipt from Mes preuves", () => {
  it("goes with its evidence id, never uploaded again, then links to the locker", async () => {
    api.sendRating.mockResolvedValue({ status: "pending" });
    await render(app(sheet()));
    // the receipt kinds only, pictures only, one file
    expect(screen.getByText(/locker 4 1 images/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId("receipt-camera"));
    expect(await screen.findByTestId("receipt-file")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("from-locker"));
    // the kept receipt replaces the photo
    expect(screen.getByTestId("receipt-kept")).toBeTruthy();
    expect(screen.queryByTestId("receipt-file")).toBeNull();
    expect(screen.getByText(/Gardé dans Mes preuves/)).toBeTruthy();

    await marks();
    await fireEvent.press(screen.getByTestId("receipt-send"));
    expect(await screen.findByTestId("receipt-pending")).toBeTruthy();
    expect(api.uploadReceipt).not.toHaveBeenCalled();
    expect(api.sendRating).toHaveBeenCalledWith(
      expect.objectContaining({
        evidence_id: "ev-kept",
        store_url: "instagram.com/chic.store.demo",
      }),
    );

    await fireEvent.press(screen.getByTestId("receipt-in-locker"));
    expect(onClose).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith("/proofs");
  });

  it("drops a kept receipt that already backs a rating", async () => {
    api.sendRating.mockRejectedValue(
      new ApiError({ status: 409, code: "receipt_reused", message: "used" }),
    );
    await render(app(sheet()));
    await fireEvent.press(screen.getByTestId("from-locker"));
    await marks();
    await fireEvent.press(screen.getByTestId("receipt-send"));
    expect(await screen.findByTestId("receipt-error")).toBeTruthy();
    expect(screen.queryByTestId("receipt-kept")).toBeNull();
    expect(screen.getByTestId("receipt-send")).toBeDisabled();
  });
});
