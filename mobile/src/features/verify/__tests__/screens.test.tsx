/**
 * Vérifier's new parts with the app's words (the website's PhoneReport and ReceiptWindow tests, on
 * the phone): a verified store's buyer report (tiles, rows, "Tout afficher", the watermark with the
 * code and @nickname), one's own number, and "Ajouter une preuve d'achat" (a store not on record,
 * the photo and the four marks, a PDF from the phone's files and a video refused, the moderator's
 * wait, a receipt already used).
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { ApiError, type PhoneLookup } from "@/lib/api";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import * as verifyApi from "../api";
import { PhoneReport } from "../components/PhoneReport";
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
    // no reference yet: the fallback kinds and the app's own words
    useReference: () => ({ data: null, error: null, loading: false, reload: () => undefined }),
    pickFiles: jest.fn(() =>
      Promise.resolve([{ uri: "file:///recu.jpg", fileName: "recu.jpg", mimeType: "image/jpeg" }]),
    ),
    // "Choisir un fichier": a PDF by default (a test may give something else)
    pickDocuments: jest.fn(() =>
      Promise.resolve([
        { uri: "file:///cache/recu.pdf", fileName: "recu.pdf", mimeType: "application/pdf" },
      ]),
    ),
    toUploadSource: jest.fn(() =>
      Promise.resolve({ name: "recu.jpg", size: 2 * 1024 * 1024, type: "image/jpeg" }),
    ),
    checkEvidenceFile: jest.fn(() => null),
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
  store.setSession({
    accessToken: "t",
    user: { id: "u1", nickname: "sami", verified_store: true } as AuthUser,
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

const side = {
  under_review: 1,
  under_review_by_type: {},
  under_final_review: 0,
  under_final_review_by_type: {},
  reviewed_total: 8,
  by_type: { unclassified: 8 },
  by_status: {},
  by_outcome: {},
  tier: "several",
} as unknown as PhoneLookup["claims_by_buyers"];

function phone(extra: Partial<PhoneLookup> = {}): PhoneLookup {
  return {
    kind: "phone",
    display: "+216 29 510 107",
    is_self: false,
    link_unresolved: false,
    claims_by_buyers: side,
    claims_by_sellers: null,
    claims_as_delivery: null,
    buyer_report: null,
    delivery_agent_report: null,
    photos: null,
    commerce: null,
    store: null,
    delivery_stats: null,
    reports: [],
    timeline: [],
    ...extra,
  } as PhoneLookup;
}

const buyerReport = {
  reported: true,
  total: 8,
  distinct_stores: 3,
  tier: "several",
  orders_delivered_confirmed: 2,
  stores_delivered: 1,
  watermark: "LK-7F3A",
  items: Array.from({ length: 8 }, (_, i) => ({
    month: "2026-09",
    type: "unclassified",
    status: "unanswered",
    outcome: null,
    buyer_replied: i === 0,
  })),
} as unknown as NonNullable<PhoneLookup["buyer_report"]>;

beforeEach(() => {
  api.uploadReceipt.mockReset();
  api.sendRating.mockReset();
});

describe("a number's report", () => {
  it("shows a verified store the buyer report, six rows then all, watermarked with the code and @nickname", async () => {
    await render(app(createElement(PhoneReport, { result: phone({ buyer_report: buyerReport }) })));
    expect(screen.getByTestId("buyer-report")).toBeTruthy();
    expect(screen.getByText("boutiques différentes")).toBeTruthy();
    expect(screen.getAllByTestId("private-row")).toHaveLength(6);
    expect(screen.getByText("8 × Type pas encore classé")).toBeTruthy();

    await fireEvent.press(screen.getByText("Tout afficher (8)"));
    expect(screen.getAllByTestId("private-row")).toHaveLength(8);
    // the watermark is hidden from screen readers, never from the eye
    expect(
      screen.getAllByText("LK-7F3A · @sami", { includeHiddenElements: true }).length,
    ).toBeGreaterThan(1);
    expect(screen.getByText("Filigrane LK-7F3A")).toBeTruthy();
  });

  it("shows one's own number on every side, with the way to Mes litiges", async () => {
    await render(
      app(
        createElement(PhoneReport, { result: phone({ is_self: true, claims_by_sellers: side }) }),
      ),
    );
    expect(screen.getByTestId("own-number")).toBeTruthy();
    expect(screen.getByText("Signalé par des acheteurs")).toBeTruthy();
    expect(screen.getByText("Signalé par des boutiques")).toBeTruthy();
    expect(screen.queryByText("Signalé comme livreur")).toBeNull();
    expect(screen.queryByTestId("watermark", { includeHiddenElements: true })).toBeNull();
  });
});

describe("the proof of purchase", () => {
  const sheet = (known: boolean, onFileInstead = jest.fn()) =>
    createElement(ReceiptSheet, {
      open: true,
      onClose: () => undefined,
      input: "instagram.com/chic.store.demo",
      storeName: "Chic",
      known,
      onFileInstead,
    });

  it("offers a claim instead for a store not on record", async () => {
    const onFileInstead = jest.fn();
    await render(app(sheet(false, onFileInstead)));
    expect(screen.getByTestId("receipt-unknown")).toBeTruthy();
    await fireEvent.press(screen.getByText("Déposer une réclamation"));
    expect(onFileInstead).toHaveBeenCalled();
    expect(screen.queryByTestId("receipt-send")).toBeNull();
  });

  it("sends the photo with the four marks, then waits for a moderator", async () => {
    api.uploadReceipt.mockResolvedValue({ id: "ev1" });
    api.sendRating.mockResolvedValue({ status: "pending" });
    await render(app(sheet(true)));
    expect(screen.getAllByTestId("receipt-kind")).toHaveLength(4);

    await fireEvent.press(screen.getByTestId("receipt-camera"));
    expect(await screen.findByTestId("receipt-file")).toBeTruthy();
    for (const c of ["matches_photos", "delivery_time", "communication", "packaging"])
      await fireEvent.press(screen.getByTestId(`receipt-mark-${c}-4`));
    await fireEvent.press(screen.getByTestId("receipt-send"));

    expect(await screen.findByTestId("receipt-pending")).toBeTruthy();
    expect(screen.getByText("En attente d'un modérateur")).toBeTruthy();
    expect(api.uploadReceipt).toHaveBeenCalledWith(
      expect.objectContaining({ name: "recu.jpg" }),
      "purchase_receipt",
      expect.any(Function),
    );
    expect(api.sendRating).toHaveBeenCalledWith({
      store_url: "instagram.com/chic.store.demo",
      evidence_id: "ev1",
      matches_photos: 4,
      delivery_time: 4,
      communication: 4,
      packaging: 4,
      comment: null,
    });
  });

  it("takes a PDF from the phone's files, shown by its name", async () => {
    const lib =
      jest.requireMock<Record<string, jest.Mock<(...args: unknown[]) => Promise<unknown>>>>(
        "@/lib/api",
      );
    lib.toUploadSource.mockResolvedValueOnce({
      name: "recu.pdf",
      size: 300 * 1024,
      type: "application/pdf",
    });
    api.uploadReceipt.mockResolvedValue({ id: "ev2" });
    api.sendRating.mockResolvedValue({ status: "pending" });
    await render(app(sheet(true)));
    await fireEvent.press(screen.getByTestId("receipt-document"));
    expect(lib.pickDocuments).toHaveBeenCalledWith({
      types: ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"],
    });
    expect(await screen.findByTestId("receipt-file")).toBeTruthy();
    expect(screen.getByText("recu.pdf")).toBeTruthy();
    for (const c of ["matches_photos", "delivery_time", "communication", "packaging"])
      await fireEvent.press(screen.getByTestId(`receipt-mark-${c}-4`));
    await fireEvent.press(screen.getByTestId("receipt-send"));
    expect(await screen.findByTestId("receipt-pending")).toBeTruthy();
    expect(api.uploadReceipt).toHaveBeenCalledWith(
      expect.objectContaining({ name: "recu.pdf" }),
      "purchase_receipt",
      expect.any(Function),
    );
  });

  it("refuses a video from the files: a photo or a PDF only", async () => {
    const lib =
      jest.requireMock<Record<string, jest.Mock<(...args: unknown[]) => Promise<unknown>>>>(
        "@/lib/api",
      );
    lib.pickDocuments.mockResolvedValueOnce([
      { uri: "file:///cache/unboxing.mp4", fileName: "unboxing.mp4", mimeType: "video/mp4" },
    ]);
    await render(app(sheet(true)));
    await fireEvent.press(screen.getByTestId("receipt-document"));
    expect(await screen.findByTestId("receipt-error")).toBeTruthy();
    expect(screen.queryByTestId("receipt-file")).toBeNull();
  });

  it("words a receipt already used", async () => {
    api.uploadReceipt.mockResolvedValue({ id: "ev1" });
    api.sendRating.mockRejectedValue(
      new ApiError({ status: 409, code: "receipt_reused", message: "receipt_reused" }),
    );
    await render(app(sheet(true)));
    await fireEvent.press(screen.getByTestId("receipt-library"));
    await screen.findByTestId("receipt-file");
    for (const c of ["matches_photos", "delivery_time", "communication", "packaging"])
      await fireEvent.press(screen.getByTestId(`receipt-mark-${c}-5`));
    await fireEvent.press(screen.getByTestId("receipt-send"));
    expect((await screen.findByTestId("receipt-error")).props.children).toMatch(
      /déjà servi pour une note/,
    );
  });
});
