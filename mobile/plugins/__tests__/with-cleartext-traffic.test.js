/* global describe, it, expect */
const plugin = require("../with-cleartext-traffic");

function manifest() {
  return {
    manifest: {
      $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
      application: [
        { $: { "android:name": ".MainApplication", "android:label": "@string/app_name" } },
      ],
    },
  };
}

describe("with-cleartext-traffic", () => {
  it("lets the main application use http:// (the demo PC has no HTTPS)", () => {
    const result = plugin.allowCleartextTraffic(manifest());
    expect(result.manifest.application[0].$["android:usesCleartextTraffic"]).toBe("true");
    expect(result.manifest.application[0].$["android:label"]).toBe("@string/app_name");
  });

  it("is on unless the build turns it off", () => {
    expect(plugin.cleartextWanted({})).toBe(true);
    expect(plugin.cleartextWanted({ TRUSTLINK_CLEARTEXT: "1" })).toBe(true);
    expect(plugin.cleartextWanted({ TRUSTLINK_CLEARTEXT: "0" })).toBe(false);
    expect(plugin.cleartextWanted({ TRUSTLINK_CLEARTEXT: "false" })).toBe(false);
  });

  it("fails loudly when the manifest has no main application", () => {
    expect(() => plugin.allowCleartextTraffic({ manifest: { $: {}, application: [] } })).toThrow();
  });

  it("registers an Android mod once", () => {
    const config = plugin({ name: "TrustLinkTN", slug: "trustlinktn" });
    expect(config.mods && config.mods.android && config.mods.android.manifest).toBeDefined();
    expect(config._internal.pluginHistory["trustlinktn-cleartext-traffic"]).toBeDefined();
  });
});
