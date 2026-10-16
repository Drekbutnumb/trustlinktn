/**
 * "Joindre un fichier" in a reply (the website's post Composer): one PDF from the phone's files,
 * offered only when the community reference allows files, checked by type and size before it goes.
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import * as libApi from "@/lib/api";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import * as communitiesApi from "../api";
import { ReplySheet } from "../components/ReplySheet";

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
    pickDocuments: jest.fn(),
    toUploadSource: jest.fn(),
  };
});

jest.mock("../api", () => ({
  getCommunityReference: jest.fn(),
  checkText: jest.fn(),
  getPostingLimits: jest.fn(),
  addComment: jest.fn(),
  maskPicture: jest.fn(),
  uploadPicture: jest.fn(),
}));

type Fn = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const api = communitiesApi as unknown as Record<string, Fn>;
const lib = libApi as unknown as Record<"pickDocuments" | "toUploadSource", Fn>;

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

const sheet = () =>
  createElement(ReplySheet, {
    open: true,
    onClose: () => undefined,
    postId: "p1",
    parent: null,
    me: "amira",
    citable: [],
    onPosted: () => undefined,
  });

function reference(files: number) {
  return {
    limits: {
      media_per_comment: 4,
      files_per_comment: files,
      file_mimes: ["application/pdf"],
      file_max_mb: 5,
    },
    report_reasons: [],
  };
}

const pdf = { uri: "file:///cache/devis.pdf", fileName: "devis.pdf", mimeType: "application/pdf" };

beforeEach(() => {
  for (const fn of [...Object.values(api), lib.pickDocuments, lib.toUploadSource])
    if (jest.isMockFunction(fn)) fn.mockReset();
  api.getPostingLimits.mockResolvedValue(null);
  api.checkText.mockResolvedValue(null);
});

describe("ReplySheet · Joindre un fichier", () => {
  it("sends one PDF from the phone's files and shows it as a file", async () => {
    api.getCommunityReference.mockResolvedValue(reference(1));
    lib.pickDocuments.mockResolvedValue([pdf]);
    lib.toUploadSource.mockResolvedValue({
      name: "devis.pdf",
      size: 200_000,
      type: "application/pdf",
    });
    api.uploadPicture.mockResolvedValue({ id: "m1", mime: "application/pdf", url: "/media/m1" });
    await render(app(sheet()));

    await fireEvent.press(await screen.findByTestId("reply-file"));
    expect(lib.pickDocuments).toHaveBeenCalledWith({ types: ["application/pdf"] });
    expect(await screen.findByTestId("file-chip")).toBeTruthy();
    expect(api.uploadPicture).toHaveBeenCalledWith(expect.objectContaining({ name: "devis.pdf" }));
  });

  it("says when the file is too heavy, and sends nothing", async () => {
    api.getCommunityReference.mockResolvedValue(reference(1));
    lib.pickDocuments.mockResolvedValue([pdf]);
    lib.toUploadSource.mockResolvedValue({
      name: "devis.pdf",
      size: 6 * 1024 * 1024,
      type: "application/pdf",
    });
    await render(app(sheet()));
    await fireEvent.press(await screen.findByTestId("reply-file"));
    expect(await screen.findByText("Ce fichier dépasse 5 Mo.")).toBeTruthy();
    expect(api.uploadPicture).not.toHaveBeenCalled();
  });

  it("refuses another type picked from a drive", async () => {
    api.getCommunityReference.mockResolvedValue(reference(1));
    lib.pickDocuments.mockResolvedValue([
      { uri: "file:///cache/x.zip", fileName: "x.zip", mimeType: "application/zip" },
    ]);
    await render(app(sheet()));
    await fireEvent.press(await screen.findByTestId("reply-file"));
    expect(await screen.findByText("Ce type de fichier n'est pas accepté ici.")).toBeTruthy();
    expect(lib.toUploadSource).not.toHaveBeenCalled();
  });

  it("is not offered when the community takes no files", async () => {
    api.getCommunityReference.mockResolvedValue(reference(0));
    await render(app(sheet()));
    await screen.findByTestId("reply-sheet");
    expect(screen.queryByTestId("reply-file")).toBeNull();
  });
});
