import {
  checkHref,
  holdSharedFiles,
  SHARED_FILES_FRESH_MS,
  SHARED_FILES_MAX,
  SHARED_TEXT_MAX,
  sharedFileAsset,
  shareTarget,
  takeSharedFiles,
  type SharedFile,
} from "../share";

const file = (over: Partial<SharedFile> = {}): SharedFile => ({
  path: "file:///data/cache/shot.png",
  mimeType: "image/png",
  fileName: "shot.png",
  size: 2048,
  width: 1080,
  height: 2340,
  ...over,
});

describe("what a share opens", () => {
  it("a link goes to Vérifier", () => {
    expect(shareTarget({ webUrl: "https://www.instagram.com/chic.tn/", text: null })).toEqual({
      kind: "check",
      q: "https://www.instagram.com/chic.tn/",
    });
  });

  it("a text with a link: the link is what Vérifier checks", () => {
    expect(
      shareTarget({
        text: "Regarde ce profil https://www.instagram.com/chic.tn?igsh=abc12 avant d'acheter",
      }),
    ).toEqual({ kind: "check", q: "https://www.instagram.com/chic.tn?igsh=abc12" });
  });

  it("a plain text (a number, words) goes to Vérifier's box as it is, cut when too long", () => {
    expect(shareTarget({ text: "  22 123 456 " })).toEqual({ kind: "check", q: "22 123 456" });
    const long = "a".repeat(SHARED_TEXT_MAX + 50);
    expect(shareTarget({ text: long })).toEqual({ kind: "check", q: "a".repeat(SHARED_TEXT_MAX) });
  });

  it("pictures and PDFs become proofs (files win over a caption)", () => {
    const target = shareTarget({
      text: "caption",
      files: [
        file(),
        file({
          path: "content://docs/7",
          mimeType: "application/pdf",
          fileName: "recu.pdf",
          width: null,
          height: null,
        }),
      ],
    });
    expect(target?.kind).toBe("proofs");
    const files = target?.kind === "proofs" ? target.files : [];
    expect(files.map((f) => [f.uri, f.mimeType, f.type, f.width])).toEqual([
      ["file:///data/cache/shot.png", "image/png", "image", 1080],
      ["content://docs/7", "application/pdf", null, 0],
    ]);
  });

  it("drops files without a path, keeps at most a few", () => {
    expect(shareTarget({ files: [file({ path: null })] })).toBeNull();
    const many = Array.from({ length: SHARED_FILES_MAX + 3 }, (_, i) =>
      file({ path: `file:///s/${i}.png` }),
    );
    const target = shareTarget({ files: many });
    expect(target?.kind === "proofs" ? target.files.length : 0).toBe(SHARED_FILES_MAX);
  });

  it("nothing readable opens nothing", () => {
    expect(shareTarget(null)).toBeNull();
    expect(shareTarget({ text: "   ", webUrl: "", files: [] })).toBeNull();
  });

  it("names a shared file from its address when the app gives no name", () => {
    expect(
      sharedFileAsset(file({ fileName: null, path: "file:///s/IMG_1.jpg", mimeType: "image/jpeg" }))
        ?.fileName,
    ).toBe("IMG_1.jpg");
  });

  it("opens Vérifier with the text in its box", () => {
    expect(checkHref("https://www.facebook.com/x?id=1&b=2")).toBe(
      "/check?q=https%3A%2F%2Fwww.facebook.com%2Fx%3Fid%3D1%26b%3D2",
    );
  });
});

describe("shared files wait for the claim flow", () => {
  const asset = sharedFileAsset(file())!;

  it("are taken once", () => {
    holdSharedFiles([asset], 1000);
    expect(takeSharedFiles(2000)).toEqual([asset]);
    expect(takeSharedFiles(3000)).toEqual([]);
  });

  it("are dropped after waiting too long", () => {
    holdSharedFiles([asset], 0);
    expect(takeSharedFiles(SHARED_FILES_FRESH_MS + 1)).toEqual([]);
  });

  it("a newer share replaces one not taken yet", () => {
    const other = sharedFileAsset(file({ path: "file:///s/other.png" }))!;
    holdSharedFiles([asset], 0);
    holdSharedFiles([other], 10);
    expect(takeSharedFiles(20)).toEqual([other]);
  });
});
