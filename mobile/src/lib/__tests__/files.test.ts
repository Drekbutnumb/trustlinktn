import * as DocumentPicker from "expo-document-picker";

import {
  acceptsMime,
  documentTypes,
  fromDocument,
  isDocumentAsset,
  pickDocuments,
} from "../api/files";
import { EVIDENCE_ACCEPT } from "../api/uploads";

jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));

const getDocument = DocumentPicker.getDocumentAsync as jest.Mock;

describe("documentTypes (the place's accept list for the phone's file picker)", () => {
  it("keeps the mime types, drops extensions, blanks and duplicates", () => {
    expect(documentTypes("image/jpeg, .heic,application/pdf,,image/jpeg")).toEqual([
      "image/jpeg",
      "application/pdf",
    ]);
    expect(documentTypes(["image/*", "APPLICATION/PDF", ".heif"])).toEqual([
      "image/*",
      "application/pdf",
    ]);
  });

  it("reads the website's evidence list (photos, videos, PDF)", () => {
    const types = documentTypes(EVIDENCE_ACCEPT);
    expect(types).toContain("application/pdf");
    expect(types).toContain("video/mp4");
    expect(types).toContain("image/heic");
    expect(types.some((t) => t.startsWith("."))).toBe(false);
  });
});

describe("acceptsMime", () => {
  it("matches a type, a wildcard, anything", () => {
    expect(acceptsMime(["application/pdf"], "application/pdf")).toBe(true);
    expect(acceptsMime(["application/pdf"], "image/png")).toBe(false);
    expect(acceptsMime(["image/*"], "image/webp")).toBe(true);
    expect(acceptsMime(["image/*"], "video/mp4")).toBe(false);
    expect(acceptsMime(["*/*"], "text/plain")).toBe(true);
  });

  it("never accepts an unknown type", () => {
    expect(acceptsMime(["*/*"], "")).toBe(false);
    expect(acceptsMime(["application/pdf"], undefined)).toBe(false);
  });
});

describe("fromDocument (a chosen file in the shape of a picked photo)", () => {
  it("names a PDF, keeps its size, draws no picture", () => {
    const asset = fromDocument({
      uri: "file:///cache/recu.pdf",
      name: "recu.pdf",
      mimeType: "application/pdf",
      size: 120_000,
    });
    expect(asset).toEqual({
      uri: "file:///cache/recu.pdf",
      width: 0,
      height: 0,
      fileName: "recu.pdf",
      type: null,
      mimeType: "application/pdf",
      fileSize: 120_000,
    });
    expect(isDocumentAsset(asset)).toBe(true);
  });

  it("guesses the type from the name when the phone gives none", () => {
    const pdf = fromDocument({ uri: "content://x/1", name: "Bordereau.PDF", mimeType: undefined });
    expect(pdf.mimeType).toBe("application/pdf");
    const photo = fromDocument({
      uri: "content://x/2",
      name: "capture.jpg",
      mimeType: "application/octet-stream",
    });
    expect(photo.mimeType).toBe("image/jpeg");
    expect(photo.type).toBe("image");
    expect(isDocumentAsset(photo)).toBe(false);
  });

  it("takes its name from the address when it has none", () => {
    expect(fromDocument({ uri: "file:///cache/doc-7.pdf", name: "" }).fileName).toBe("doc-7.pdf");
  });

  it("says a video is a video", () => {
    const video = fromDocument({ uri: "file:///v.mp4", name: "v.mp4", mimeType: "video/mp4" });
    expect(video.type).toBe("video");
    expect(isDocumentAsset(video)).toBe(false);
  });
});

describe("pickDocuments", () => {
  beforeEach(() => getDocument.mockReset());

  it("asks the picker for the place's types and returns the files as picked assets", async () => {
    getDocument.mockResolvedValue({
      canceled: false,
      assets: [
        { uri: "file:///a.pdf", name: "a.pdf", mimeType: "application/pdf", size: 10 },
        { uri: "file:///b.png", name: "b.png", mimeType: "image/png", size: 20 },
      ],
    });
    const out = await pickDocuments({ types: "image/png,.heic,application/pdf", multiple: true });
    expect(getDocument).toHaveBeenCalledWith({
      type: ["image/png", "application/pdf"],
      multiple: true,
      copyToCacheDirectory: true,
      base64: false,
    });
    expect(out.map((a) => [a.fileName, a.mimeType])).toEqual([
      ["a.pdf", "application/pdf"],
      ["b.png", "image/png"],
    ]);
  });

  it("one file by default; any type when the list has none", async () => {
    getDocument.mockResolvedValue({ canceled: true, assets: null });
    expect(await pickDocuments({ types: [] })).toEqual([]);
    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({ type: "*/*", multiple: false }),
    );
  });
});
