import { describe, expect, it } from "vitest";

import { storeKindOf } from "../components/useStoreKind";

describe("storeKindOf (the account button's store tag)", () => {
  it("a store born here is 'native': the button says 'Vérifiée sur TrustLinkTN'", () => {
    expect(storeKindOf([{ active: true, verification_kind: "native" }])).toBe("native");
  });
  it("a store born here that also proved its Instagram page stays native; lapsed rows do not count", () => {
    expect(
      storeKindOf([
        { active: true, verification_kind: "native" },
        { active: true, verification_kind: "social" },
      ]),
    ).toBe("native");
    expect(storeKindOf([{ active: true, verification_kind: "social" }])).toBe("social");
    expect(
      storeKindOf([
        { active: false, verification_kind: "native" },
        { active: true, verification_kind: "social" },
      ]),
    ).toBe("social");
    expect(storeKindOf([])).toBe(null);
  });
});
