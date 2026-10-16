import {
  hostOf,
  hostOfHostUri,
  resolveApiOrigin,
  resolveWebOrigin,
  WEB_PREVIEW_API,
  WEB_PREVIEW_SITE,
} from "../config";

describe("hostOf", () => {
  it("reads the host of an origin or a URL", () => {
    expect(hostOf("http://192.168.1.20:8000")).toBe("192.168.1.20");
    expect(hostOf("https://trustlink.example/disputes/1")).toBe("trustlink.example");
    expect(hostOf("http://[::1]:8000")).toBe("[::1]");
    expect(hostOf(" http://10.0.0.5 ")).toBe("10.0.0.5");
  });

  it("returns null when there is no host", () => {
    expect(hostOf("")).toBeNull();
    expect(hostOf(undefined)).toBeNull();
    expect(hostOf("192.168.1.20:8000")).toBeNull();
  });
});

describe("hostOfHostUri", () => {
  it("drops Expo's port (and a scheme if any)", () => {
    expect(hostOfHostUri("192.168.137.1:8081")).toBe("192.168.137.1");
    expect(hostOfHostUri("exp://192.168.1.20:8081")).toBe("192.168.1.20");
    expect(hostOfHostUri("abc-anonymous-8081.exp.direct")).toBe("abc-anonymous-8081.exp.direct");
    expect(hostOfHostUri("[fe80::1]:8081")).toBe("[fe80::1]");
  });

  it("returns null when Expo gives nothing (a release APK)", () => {
    expect(hostOfHostUri(undefined)).toBeNull();
    expect(hostOfHostUri("")).toBeNull();
  });
});

describe("resolveApiOrigin", () => {
  it("takes the build's address first, without a trailing slash", () => {
    expect(
      resolveApiOrigin({
        env: "http://192.168.137.1:8000/",
        platform: "android",
        hostUri: "10.0.0.2:8081",
      }),
    ).toBe("http://192.168.137.1:8000");
  });

  it("uses the e2e API in the browser preview", () => {
    expect(resolveApiOrigin({ platform: "web", hostUri: "127.0.0.1:8081" })).toBe(WEB_PREVIEW_API);
  });

  it("uses the PC that serves the app on a phone", () => {
    expect(resolveApiOrigin({ platform: "android", hostUri: "192.168.1.20:8081" })).toBe(
      "http://192.168.1.20:8000",
    );
  });

  it("ignores an empty build value and falls back to 127.0.0.1 without Expo", () => {
    expect(resolveApiOrigin({ env: "  ", platform: "android", hostUri: null })).toBe(
      "http://127.0.0.1:8000",
    );
  });
});

describe("resolveWebOrigin", () => {
  it("takes the build's address first", () => {
    expect(
      resolveWebOrigin({
        env: "http://192.168.137.1:3000//",
        platform: "android",
        apiOrigin: "http://x:8000",
      }),
    ).toBe("http://192.168.137.1:3000");
  });

  it("pairs the browser preview's e2e API with that copy's website", () => {
    // the API writes its links (a shared report) with PUBLIC_BASE_URL 3100: the app's must match
    expect(resolveWebOrigin({ platform: "web", apiOrigin: WEB_PREVIEW_API })).toBe(
      WEB_PREVIEW_SITE,
    );
    expect(WEB_PREVIEW_SITE).toBe("http://127.0.0.1:3100");
    // the preview pointed at the main API (8000): the main website, as on demo day
    expect(resolveWebOrigin({ platform: "web", apiOrigin: "http://127.0.0.1:8000" })).toBe(
      "http://127.0.0.1:3000",
    );
  });

  it("follows the API's PC on port 3000 on a phone (never the phone itself)", () => {
    expect(resolveWebOrigin({ platform: "android", apiOrigin: "http://192.168.1.20:8000" })).toBe(
      "http://192.168.1.20:3000",
    );
    expect(resolveWebOrigin({ platform: "ios", apiOrigin: "http://192.168.137.1:8000" })).toBe(
      "http://192.168.137.1:3000",
    );
  });

  it("chains with the API: Expo's host gives both addresses", () => {
    const api = resolveApiOrigin({ platform: "android", hostUri: "192.168.1.20:8081" });
    expect(resolveWebOrigin({ platform: "android", apiOrigin: api })).toBe(
      "http://192.168.1.20:3000",
    );
  });

  it("falls back to 127.0.0.1 when the API origin has no host", () => {
    expect(resolveWebOrigin({ platform: "android", apiOrigin: "" })).toBe("http://127.0.0.1:3000");
  });
});
