import { entryTarget, gateTarget } from "../gate";

describe("auth gate", () => {
  it("sends a signed-out person to sign-in from any page", () => {
    expect(gateTarget("signed_out", "(tabs)")).toBe("/sign-in");
    expect(gateTarget("signed_out", "disputes")).toBe("/sign-in");
    expect(gateTarget("signed_out", "stores")).toBe("/sign-in");
    expect(gateTarget("signed_out", "o")).toBe("/sign-in");
  });

  it("leaves sign-in and sign-up open", () => {
    expect(gateTarget("signed_out", "sign-in")).toBeNull();
    expect(gateTarget("signed_out", "sign-up")).toBeNull();
    expect(gateTarget("signed_out", undefined)).toBeNull();
  });

  it("does nothing while the session loads or once signed in", () => {
    expect(gateTarget("unknown", "disputes")).toBeNull();
    expect(gateTarget("signed_in", "disputes")).toBeNull();
  });

  it("opens the app on sign-in, or on Accueil when signed in", () => {
    expect(entryTarget("unknown")).toBeNull();
    expect(entryTarget("signed_out")).toBe("/sign-in");
    expect(entryTarget("signed_in")).toBe("/(tabs)/home");
  });
});
