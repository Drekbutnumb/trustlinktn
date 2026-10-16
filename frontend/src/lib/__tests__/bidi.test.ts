import { describe, expect, it } from "vitest";

import { isolate } from "../bidi";

describe("isolate", () => {
  it("makes a name one piece inside an Arabic sentence", () => {
    expect(isolate("Robe lin beige", "ar")).toBe("⁨Robe lin beige⁩");
  });
  it("leaves French and English text byte for byte, and an empty value empty", () => {
    expect(isolate("Robe lin beige", "fr")).toBe("Robe lin beige");
    expect(isolate("ORD-1", "en")).toBe("ORD-1");
    expect(isolate("", "ar")).toBe("");
  });
});
