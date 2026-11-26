import { retype } from "../api/files";

describe("retype", () => {
  it("keeps the same bytes and only changes the type", async () => {
    const raw = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], { type: "" });
    const out = retype(raw, "image/png");
    expect(out.type).toBe("image/png");
    expect(out.size).toBe(raw.size);
    expect(new Uint8Array(await out.arrayBuffer())).toEqual(new Uint8Array(await raw.arrayBuffer()));
  });

  it("returns the same blob when the type is already right", () => {
    const raw = new Blob(["x"], { type: "image/jpeg" });
    expect(retype(raw, "image/jpeg")).toBe(raw);
  });
});
