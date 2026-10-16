/**
 * A reply with files kept in "Mes preuves" (the website's `postEntry(..., kept)`): the picked files
 * are uploaded, the kept ones go as their evidence ids (no re-upload), in the same entry.
 */
import { describe, expect, it, jest } from "@jest/globals";

import { publishEntry } from "../api";
import * as webApi from "../web/api";

jest.mock("@/lib/api", () => ({
  toUploadSource: jest.fn((asset: { fileName: string }) =>
    Promise.resolve({ name: asset.fileName, size: 10, type: "image/jpeg" }),
  ),
}));
jest.mock("../web/api", () => ({ postEntry: jest.fn(() => Promise.resolve()) }));

const postEntry = webApi.postEntry as unknown as jest.Mock;

describe("a reply's proofs", () => {
  it("sends the picked files and the kept ones in one entry", async () => {
    await publishEntry(
      "c1",
      "reply" as never,
      "Le colis est parti le 3/10, voici le bordereau.",
      [{ uri: "file:///a.jpg", fileName: "a.jpg" } as never],
      ["ev-kept-1", "ev-kept-2"],
    );
    expect(postEntry).toHaveBeenCalledWith(
      "c1",
      "reply",
      "Le colis est parti le 3/10, voici le bordereau.",
      [expect.objectContaining({ name: "a.jpg" })],
      ["ev-kept-1", "ev-kept-2"],
    );
  });

  it("sends kept files alone (no file picked)", async () => {
    postEntry.mockClear();
    await publishEntry("c1", "evidence" as never, "Voici la preuve.", [], ["ev-kept-1"]);
    expect(postEntry).toHaveBeenCalledWith("c1", "evidence", "Voici la preuve.", [], ["ev-kept-1"]);
  });
});
