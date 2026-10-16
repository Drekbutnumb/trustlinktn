/**
 * "Mes preuves" on the phone (the website's ProofsScreen / KeepDialog / Recorder / ProofPicker tests):
 * the purchases and their files (level, "Filmé ici", the server's times, the claim a file is in),
 * "Ouvrir un litige avec ces preuves", removing with a confirmation, the empty locker, a store's
 * "Mes envois"; "Ajouter un achat" (a link or a few words, a file sent at once, then kept); the
 * recorder's run (camera first, the session, the upload, the server's times) and every error's
 * words; "Depuis mes preuves" (groups, picks, one at most for a receipt).
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import * as camera from "../camera";
import { KeepSheet } from "../components/KeepSheet";
import { ProofPicker } from "../components/ProofPicker";
import { ProofsScreen } from "../components/ProofsScreen";
import { RecorderPanel } from "../components/Recorder";
import * as webApi from "../web/api";
import { resetProofsReference } from "../web/hooks/useProofsReference";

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
      Promise.resolve([
        { uri: "file:///capture.jpg", fileName: "capture.jpg", mimeType: "image/jpeg" },
      ]),
    ),
    pickDocuments: jest.fn(() => Promise.resolve([])),
    toUploadSource: jest.fn(() =>
      Promise.resolve({ name: "capture.jpg", size: 1024, type: "image/jpeg" }),
    ),
    checkEvidenceFile: jest.fn(() => null),
    uploadEvidence: jest.fn(() => Promise.resolve({ id: "ev-new" })),
  };
});

jest.mock("../web/api", () => ({
  proofsReference: jest.fn(),
  listPurchases: jest.fn(),
  getPurchase: jest.fn(),
  createPurchase: jest.fn(),
  patchPurchase: jest.fn(),
  removePurchase: jest.fn(),
  keepFiles: jest.fn(),
  removeFile: jest.fn(),
  pickableFiles: jest.fn(),
  orderProofs: jest.fn(),
  openRecording: jest.fn(),
  sendRecording: jest.fn(),
}));

jest.mock("../camera", () => ({
  askCamera: jest.fn(),
  recordVideo: jest.fn(),
}));

type Mock = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const api = webApi as unknown as Record<keyof typeof webApi, Mock>;
const cam = camera as unknown as Record<"askCamera" | "recordVideo", Mock>;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function app(children: ReactNode, user: Partial<AuthUser> = { verified_store: false }) {
  const store = createAuthStore({ channel: false });
  store.setSession({
    accessToken: "t",
    user: { id: "u1", nickname: "amira", ...user } as AuthUser,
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

const REFERENCE = {
  kinds: ["other", "payment_receipt", "chat_screenshot", "unboxing_video"],
  recording_kinds: {},
  packing_order_states: ["confirmed", "shipped"],
  video_max_seconds: 120,
  grace_seconds: 20,
  session_ttl_seconds: 900,
  recording_mimes: ["video/webm", "video/mp4"],
  files_per_purchase: 12,
  label_max_chars: 120,
  note_max_chars: 1000,
};

const evidence = (id: string, kind: string, mime = "image/jpeg") => ({
  id,
  kind,
  mime,
  size_bytes: 1000,
  status: "ready",
  strength_level: kind === "unboxing_video" ? 2 : 1,
  reused_elsewhere: false,
  uploaded_at: null,
  processing_status: "done",
  viewable: true,
  shared_with_other_party: false,
  video: mime.startsWith("video/") ? { duration_label: "0:42" } : null,
});

const VIDEO_FILE = {
  id: "kf2",
  purchase_id: "p1",
  side: "buyer",
  evidence: evidence("ev2", "unboxing_video", "video/mp4"),
  view_url: null,
  kept_at: "2026-10-16T10:00:00Z",
  captured_in_app: true,
  usable: true,
  in_claim: null,
  rating: null,
  recording: {
    purpose: "unboxing",
    started_at: "2026-10-16T09:00:00Z",
    stopped_at: "2026-10-16T09:00:42Z",
    seconds: 42,
    sha256: "3f9a1c2b00000000000000000000000000000000000000000000000000d41e",
    fits: true,
  },
};

const PURCHASE = {
  id: "p1",
  side: "buyer",
  order: { id: "o1", reference: "ORD-E6QY2N", source: "market", status: "delivered" },
  store: { profile_id: "s1", name: "Chic Store", slug: "chic-store", url: null, platform: null },
  store_url: null,
  purchased_on: "2026-10-12",
  label: null,
  note: "Taille M, 95 DT",
  files: [
    {
      ...VIDEO_FILE,
      id: "kf1",
      evidence: evidence("ev1", "chat_screenshot"),
      captured_in_app: false,
      recording: null,
      in_claim: { claim_id: "c1", case_number: "TL-2026-0042" },
      usable: false,
    },
    VIDEO_FILE,
  ],
  files_max: 12,
  created_at: "2026-10-12T10:00:00Z",
  updated_at: "2026-10-16T10:00:00Z",
};

beforeEach(() => {
  resetProofsReference();
  for (const fn of Object.values(api)) if (typeof fn?.mockReset === "function") fn.mockReset();
  for (const fn of Object.values(cam)) if (typeof fn?.mockReset === "function") fn.mockReset();
  (router.push as jest.Mock).mockReset();
  api.proofsReference.mockResolvedValue(REFERENCE);
});

describe("the locker", () => {
  it("shows each purchase with its files, their facts and the claim one is in", async () => {
    api.listPurchases.mockResolvedValue({ items: [PURCHASE], next_cursor: null });
    await render(app(createElement(ProofsScreen)));

    expect(await screen.findByText("Chic Store")).toBeTruthy();
    expect(screen.getByText(/Commande Marché · ORD-E6QY2N/i)).toBeTruthy();
    expect(screen.getByText("Taille M, 95 DT")).toBeTruthy();
    expect(screen.getAllByTestId("proof-file")).toHaveLength(2);
    expect(screen.getAllByTestId("proof-level").map((n) => n.props.children)).toBeTruthy();
    expect(screen.getByTestId("proof-captured")).toBeTruthy();
    expect(screen.getByTestId("proof-times")).toBeTruthy();
    expect(screen.getByText("Empreinte 3f9a1c2b…d41e")).toBeTruthy();
    // a buyer's card: unboxing, the files' claim, the store, the order
    expect(screen.getByText("Filmer le déballage")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("proof-in-claim"));
    expect(router.push).toHaveBeenCalledWith("/disputes/c1");
    await fireEvent.press(screen.getByTestId("proof-dispute"));
    expect(router.push).toHaveBeenCalledWith("/disputes/new?about=store&order=o1&proofs=p1");
    expect(api.listPurchases).toHaveBeenCalledWith({ side: "buyer", limit: 20 }, expect.anything());
  });

  it("removes a purchase after its confirmation", async () => {
    api.listPurchases.mockResolvedValue({ items: [PURCHASE], next_cursor: null });
    api.removePurchase.mockResolvedValue(undefined);
    await render(app(createElement(ProofsScreen)));
    await fireEvent.press(await screen.findByTestId("proof-remove"));
    expect(screen.getByText(/Retirer cet achat \?/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("proof-remove-yes"));
    await waitFor(() => expect(screen.queryByTestId("proof-purchase")).toBeNull());
    expect(api.removePurchase).toHaveBeenCalledWith("p1");
  });

  it("saves the private note", async () => {
    api.listPurchases.mockResolvedValue({ items: [PURCHASE], next_cursor: null });
    api.patchPurchase.mockResolvedValue({ ...PURCHASE, note: "Payé à la livraison" });
    await render(app(createElement(ProofsScreen)));
    await fireEvent.press(await screen.findByText("Modifier la note"));
    await fireEvent.changeText(screen.getByTestId("proof-note-input"), "  Payé à la livraison ");
    await fireEvent.press(screen.getByTestId("proof-note-save"));
    expect(await screen.findByText("Payé à la livraison")).toBeTruthy();
    expect(api.patchPurchase).toHaveBeenCalledWith("p1", { note: "Payé à la livraison" });
  });

  it("lists what to keep when nothing is kept yet", async () => {
    api.listPurchases.mockResolvedValue({ items: [], next_cursor: null });
    await render(app(createElement(ProofsScreen)));
    expect(await screen.findByTestId("proofs-empty")).toBeTruthy();
    expect(screen.getByText(/la vidéo du déballage, filmée ici/)).toBeTruthy();
    expect(screen.queryByTestId("proofs-tabs")).toBeNull();
  });

  it("gives a verified store its packing videos (Mes envois), without 'Ajouter un achat'", async () => {
    api.listPurchases.mockResolvedValue({ items: [], next_cursor: null });
    await render(app(createElement(ProofsScreen), { verified_store: true }));
    await fireEvent.press(await screen.findByText("Mes envois"));
    await waitFor(() =>
      expect(api.listPurchases).toHaveBeenLastCalledWith(
        { side: "store", limit: 20 },
        expect.anything(),
      ),
    );
    expect(await screen.findByText(/Filmez-les depuis Ma boutique/)).toBeTruthy();
    expect(screen.queryByTestId("proofs-add")).toBeNull();
  });
});

describe("Ajouter un achat", () => {
  it("needs a link or a few words, sends a file at once, then keeps the purchase", async () => {
    const onKept = jest.fn();
    api.createPurchase.mockResolvedValue({ ...PURCHASE, id: "p2" });
    await render(
      app(
        createElement(KeepSheet, {
          open: true,
          onClose: () => undefined,
          target: { outside: true },
          onKept,
        }),
      ),
    );
    expect(screen.getByTestId("keep-save")).toBeDisabled();
    expect(screen.getByText(/Donnez le lien de la boutique/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId("keep-camera"));
    expect(await screen.findByText("capture.jpg")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("keep-label"), "Robe noire, taille M");
    await waitFor(() => expect(screen.getByTestId("keep-save")).not.toBeDisabled());
    await fireEvent.press(screen.getByTestId("keep-save"));

    await waitFor(() => expect(onKept).toHaveBeenCalled());
    expect(api.createPurchase).toHaveBeenCalledWith(
      expect.objectContaining({
        side: "buyer",
        label: "Robe noire, taille M",
        store_url: null,
        evidence_ids: ["ev-new"],
      }),
    );
  });

  it("words the server's refusal (a link that is not a store)", async () => {
    api.createPurchase.mockRejectedValue(
      new ApiError({ status: 422, code: "not_a_store", message: "no" }),
    );
    await render(
      app(
        createElement(KeepSheet, {
          open: true,
          onClose: () => undefined,
          target: { outside: true },
          onKept: () => undefined,
        }),
      ),
    );
    await fireEvent.changeText(screen.getByTestId("keep-store"), "wa.me/21622123456");
    await fireEvent.press(screen.getByTestId("keep-save"));
    expect(await screen.findByText(/Ce lien n'est pas une page de boutique/)).toBeTruthy();
  });

  it("keeps files with an order (Garder une preuve)", async () => {
    api.createPurchase.mockResolvedValue(PURCHASE);
    await render(
      app(
        createElement(KeepSheet, {
          open: true,
          onClose: () => undefined,
          target: { orderId: "o1", side: "buyer" },
          onKept: () => undefined,
        }),
      ),
    );
    expect(screen.getByText("Garder une preuve")).toBeTruthy();
    expect(screen.queryByTestId("keep-store")).toBeNull();
    await fireEvent.press(screen.getByTestId("keep-gallery"));
    await waitFor(() => expect(screen.getByTestId("keep-save")).not.toBeDisabled());
    await fireEvent.press(screen.getByTestId("keep-save"));
    await waitFor(() =>
      expect(api.createPurchase).toHaveBeenCalledWith({
        order_id: "o1",
        side: "buyer",
        evidence_ids: ["ev-new"],
      }),
    );
  });
});

describe("the recorder", () => {
  const SESSION = {
    id: "s1",
    purpose: "unboxing",
    kind: "unboxing_video",
    nonce: "n1",
    started_at: "2026-10-16T09:00:00Z",
    expires_at: "2026-10-16T09:15:00Z",
    max_seconds: 120,
    grace_seconds: 20,
    mimes: ["video/webm", "video/mp4"],
    order_id: "o1",
    purchase_id: null,
  };
  const VIDEO = { uri: "file:///film.mp4", fileName: "film.mp4", mimeType: "video/mp4" };

  beforeEach(() => {
    const lib = jest.requireMock<Record<string, jest.Mock>>("@/lib/api");
    lib.toUploadSource!.mockImplementation(() =>
      Promise.resolve({ name: "film.mp4", size: 4096, type: "video/mp4" }),
    );
  });

  const panel = (onDone = jest.fn()) =>
    app(createElement(RecorderPanel, { target: { purpose: "unboxing", orderId: "o1" }, onDone }));

  it("asks the camera, opens the session, films, sends the MP4 and shows the server's times", async () => {
    cam.askCamera.mockResolvedValue("granted");
    api.openRecording.mockResolvedValue(SESSION);
    cam.recordVideo.mockResolvedValue({ status: "filmed", asset: VIDEO });
    api.sendRecording.mockResolvedValue({ purchase: PURCHASE, file: VIDEO_FILE });
    const onDone = jest.fn();
    await render(panel(onDone));
    expect(await screen.findByText(/2:00 au plus/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId("recorder-start"));
    expect(await screen.findByTestId("recorder-done")).toBeTruthy();
    expect(api.openRecording).toHaveBeenCalledWith({
      purpose: "unboxing",
      order_id: "o1",
      purchase_id: null,
    });
    expect(cam.recordVideo).toHaveBeenCalledWith(120);
    expect(api.sendRecording).toHaveBeenCalledWith(
      SESSION,
      expect.objectContaining({ size: 4096 }),
      "video/mp4",
      expect.any(Function),
    );
    expect(screen.getByText(/Empreinte 3f9a1c2b…d41e/)).toBeTruthy();
    expect(onDone).toHaveBeenCalled();
  });

  it("opens no session when the camera is refused", async () => {
    cam.askCamera.mockResolvedValue("denied");
    await render(panel());
    await fireEvent.press(screen.getByTestId("recorder-start"));
    expect(await screen.findByText(/réglages du téléphone/)).toBeTruthy();
    expect(api.openRecording).not.toHaveBeenCalled();
    expect(screen.getByText("Réessayer")).toBeTruthy();
  });

  it("says nothing was kept when the camera is closed without a video", async () => {
    cam.askCamera.mockResolvedValue("granted");
    api.openRecording.mockResolvedValue(SESSION);
    cam.recordVideo.mockResolvedValue({ status: "cancelled" });
    await render(panel());
    await fireEvent.press(screen.getByTestId("recorder-start"));
    expect(await screen.findByText(/Aucune vidéo n'a été gardée/)).toBeTruthy();
    expect(api.sendRecording).not.toHaveBeenCalled();
  });

  it("refuses a film the server does not take (an iPhone's QuickTime)", async () => {
    cam.askCamera.mockResolvedValue("granted");
    api.openRecording.mockResolvedValue(SESSION);
    cam.recordVideo.mockResolvedValue({ status: "filmed", asset: VIDEO });
    const lib = jest.requireMock<Record<string, jest.Mock>>("@/lib/api");
    lib.toUploadSource!.mockImplementation(() =>
      Promise.resolve({ name: "film.mov", size: 4096, type: "video/quicktime" }),
    );
    await render(panel());
    await fireEvent.press(screen.getByTestId("recorder-start"));
    expect(await screen.findByText(/pas dans un format accepté/)).toBeTruthy();
    expect(api.sendRecording).not.toHaveBeenCalled();
  });

  it.each([
    ["recording_too_late", /a duré plus que permis/],
    ["recording_expired", /La session a expiré/],
    ["order_state_invalid", /L'emballage se filme quand la commande est confirmée/],
    ["proof_files_full", /a déjà tous ses fichiers/],
    ["rate_limited", /Trop d'enregistrements aujourd'hui/],
    ["recording_used", /La vidéo n'a pas pu être envoyée/],
    ["recording_not_found", /La vidéo n'a pas pu être envoyée/],
    ["invalid_purpose", /La vidéo n'a pas pu être envoyée/],
    ["target_required", /La vidéo n'a pas pu être envoyée/],
  ])("words %s as the website does", async (code, words) => {
    cam.askCamera.mockResolvedValue("granted");
    const refusal = new ApiError({ status: 409, code, message: code });
    if (
      code === "recording_too_late" ||
      code === "recording_used" ||
      code === "recording_not_found"
    ) {
      api.openRecording.mockResolvedValue(SESSION);
      cam.recordVideo.mockResolvedValue({ status: "filmed", asset: VIDEO });
      api.sendRecording.mockRejectedValue(refusal);
    } else {
      api.openRecording.mockRejectedValue(refusal);
    }
    await render(panel());
    await fireEvent.press(screen.getByTestId("recorder-start"));
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.getByTestId("recorder-error")).toBeTruthy();
  });
});

describe("Depuis mes preuves", () => {
  const pickable = (id: string, purchaseId: string, orderId: string | null, kind: string) => ({
    ...VIDEO_FILE,
    id,
    purchase_id: purchaseId,
    evidence: evidence(`ev-${id}`, kind),
    recording: null,
    captured_in_app: false,
    purchase: {
      id: purchaseId,
      side: "buyer",
      order: orderId
        ? { id: orderId, reference: `REF-${orderId}`, source: "market", status: "delivered" }
        : null,
      store: null,
      store_url: orderId ? null : "instagram.com/chic",
      purchased_on: null,
      label: orderId ? null : "Robe noire",
    },
  });

  it("groups by purchase (the claim's order first), picks several and sends them", async () => {
    api.pickableFiles.mockResolvedValue([
      pickable("a", "p1", null, "payment_receipt"),
      pickable("b", "p2", "o9", "chat_screenshot"),
      pickable("c", "p1", null, "chat_screenshot"),
    ]);
    const onPick = jest.fn();
    await render(
      app(
        createElement(ProofPicker, {
          open: true,
          onClose: () => undefined,
          onPick,
          orderId: "o9",
          exclude: ["ev-c"],
        }),
      ),
    );
    const picks = await screen.findAllByTestId("proof-pick");
    // "c" is already in the form: not offered again
    expect(picks).toHaveLength(2);
    expect(screen.getByTestId("proof-picker-add")).toBeDisabled();
    await fireEvent.press(picks[0]!);
    await fireEvent.press(picks[1]!);
    await fireEvent.press(screen.getByTestId("proof-picker-add"));
    expect(onPick).toHaveBeenCalledWith([
      expect.objectContaining({ id: "a" }),
      expect.objectContaining({ id: "b" }),
    ]);
  });

  it("takes one file at most for a receipt, and says when nothing is left", async () => {
    api.pickableFiles.mockResolvedValue([
      pickable("a", "p1", null, "payment_receipt"),
      pickable("b", "p1", null, "payment_receipt"),
    ]);
    const onPick = jest.fn();
    await render(
      app(
        createElement(ProofPicker, {
          open: true,
          onClose: () => undefined,
          onPick,
          kinds: ["payment_receipt"],
          images: true,
          max: 1,
        }),
      ),
    );
    const picks = await screen.findAllByTestId("proof-pick");
    await fireEvent.press(picks[0]!);
    await fireEvent.press(picks[1]!);
    await fireEvent.press(screen.getByTestId("proof-picker-add"));
    expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ id: "b" })]);
    expect(api.pickableFiles).toHaveBeenCalledWith(
      { kinds: ["payment_receipt"], images: true },
      expect.anything(),
    );
  });

  it("points to the locker when nothing can be added", async () => {
    api.pickableFiles.mockResolvedValue([]);
    await render(
      app(
        createElement(ProofPicker, {
          open: true,
          onClose: () => undefined,
          onPick: () => undefined,
        }),
      ),
    );
    expect(await screen.findByTestId("proof-picker-empty")).toBeTruthy();
    await fireEvent.press(screen.getByText(/Ouvrir Mes preuves/));
    expect(router.push).toHaveBeenCalledWith("/proofs");
  });
});
