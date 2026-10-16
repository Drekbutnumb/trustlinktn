import { Platform } from "react-native";

import { api } from "@/lib/api";

import {
  easProjectId,
  isExpoPushToken,
  needsRegistration,
  notificationPath,
  parseRegistration,
  pushBlocker,
  pushWanted,
  registerThisPhone,
  resetPushForTests,
  unregisterThisPhone,
  type PushChannel,
} from "../push";

const mockStore = new Map<string, string>();
const mockConstants: {
  easConfig: { projectId?: string } | null;
  expoConfig: { extra?: unknown } | null;
} = { easConfig: null, expoConfig: null };
const mockEnv = { expoGo: false };

jest.mock("@/lib/storage", () => ({
  KEYS: { pushDevice: "tl_push_device", pushAsked: "tl_push_asked" },
  getItem: (key: string) => mockStore.get(key) ?? null,
  setItem: (key: string, value: string) => void mockStore.set(key, value),
  removeItem: (key: string) => void mockStore.delete(key),
}));

// read at call time (the module is imported before these values exist)
jest.mock("expo-constants", () => ({
  __esModule: true,
  get default() {
    return mockConstants;
  },
}));
jest.mock("@/lib/runtime", () => ({ inExpoGo: () => mockEnv.expoGo }));

jest.mock("@/lib/api", () => ({
  api: { POST: jest.fn(), DELETE: jest.fn(), GET: jest.fn() },
  // the calls below resolve with the data itself
  unwrap: (call: Promise<unknown>) => call,
}));

jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 6 },
  AndroidNotificationVisibility: { PRIVATE: 0 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const N = require("expo-notifications") as Record<string, jest.Mock>;
const post = api.POST as unknown as jest.Mock;
const del = api.DELETE as unknown as jest.Mock;

const PROJECT = "0f3c2b1a-1111-4222-8333-944445555666";
const TOKEN = "ExponentPushToken[abcdefghij1234]";
const channel: PushChannel = { name: "Litiges", description: "…", lightColor: "#E70013" };
const os = Platform.OS;

function setOS(value: string) {
  Object.defineProperty(Platform, "OS", { value, configurable: true, writable: true });
}

beforeEach(() => {
  mockStore.clear();
  mockConstants.easConfig = null;
  mockConstants.expoConfig = { extra: { eas: { projectId: PROJECT } } };
  mockEnv.expoGo = false;
  setOS("android");
  resetPushForTests();
  for (const fn of Object.values(N))
    if (typeof fn === "function" && "mockReset" in fn) fn.mockReset();
  N.setNotificationChannelAsync.mockResolvedValue(null);
  N.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  N.requestPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
  N.getExpoPushTokenAsync.mockResolvedValue({ type: "expo", data: TOKEN });
  post.mockReset();
  post.mockResolvedValue({ id: "11111111-2222-4333-8444-555555555555", created: true });
  del.mockReset();
  del.mockResolvedValue(undefined);
});

// the development log's lines ("[push] not registered: …") stay out of the test output
const info = jest.spyOn(console, "info").mockImplementation(() => undefined);

afterAll(() => {
  setOS(os);
  info.mockRestore();
});

describe("which build gets pushes", () => {
  it("never the browser, never Expo Go on Android, never without a project id", () => {
    expect(pushBlocker({ platform: "web", expoGo: false, projectId: PROJECT })).toBe("web");
    expect(pushBlocker({ platform: "android", expoGo: true, projectId: PROJECT })).toBe(
      "expoGoAndroid",
    );
    expect(pushBlocker({ platform: "android", expoGo: false, projectId: null })).toBe(
      "noProjectId",
    );
    expect(pushBlocker({ platform: "android", expoGo: false, projectId: PROJECT })).toBeNull();
    // Expo Go on iOS still gets remote pushes
    expect(pushBlocker({ platform: "ios", expoGo: true, projectId: PROJECT })).toBeNull();
  });

  it("reads the project id from the build, then app.json, then the environment", () => {
    const other = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    expect(
      easProjectId({ easConfig: { projectId: other }, extra: { eas: { projectId: PROJECT } } }),
    ).toBe(other);
    expect(easProjectId({ extra: { eas: { projectId: PROJECT } }, env: other })).toBe(PROJECT);
    expect(easProjectId({ env: ` ${other} ` })).toBe(other);
    expect(easProjectId({ extra: { eas: { projectId: "" } }, env: "" })).toBeNull();
    expect(easProjectId({ extra: { eas: { projectId: "not a project id!" } } })).toBeNull();
    expect(easProjectId({})).toBeNull();
  });
});

describe("the page a tapped push opens", () => {
  it("takes the website's paths", () => {
    expect(notificationPath({ url: "/orders/7d1e", kind: "order.confirmed" })).toBe("/orders/7d1e");
    expect(notificationPath({ url: "/messages?c=42" })).toBe("/messages?c=42");
    expect(notificationPath({ url: " /home?feed=community&community=mode " })).toBe(
      "/home?feed=community&community=mode",
    );
  });

  it("never another site, a scheme or nonsense", () => {
    for (const url of [
      "https://evil.example/x",
      "//evil.example/x",
      "/javascript:alert(1)",
      "/a\\b",
      "/a b",
      "orders/1",
      `/${"x".repeat(600)}`,
      42,
    ]) {
      expect(notificationPath({ url })).toBeNull();
    }
    expect(notificationPath(null)).toBeNull();
    expect(notificationPath("/orders/1")).toBeNull();
  });
});

describe("her settings and the kept registration", () => {
  it("wants pushes when one group has push on, or when nothing is known", () => {
    expect(pushWanted([{ push: false }, { push: true }])).toBe(true);
    expect(pushWanted([{ push: false }, { push: false }])).toBe(false);
    expect(pushWanted(null)).toBe(true);
    expect(pushWanted([])).toBe(true);
  });

  it("reads back what it kept, else nothing", () => {
    const kept = { userId: "u1", token: TOKEN, id: "11111111-2222-4333-8444-555555555555" };
    expect(parseRegistration(JSON.stringify(kept))).toEqual(kept);
    expect(parseRegistration("{oops")).toBeNull();
    expect(parseRegistration(JSON.stringify({ ...kept, token: "nope" }))).toBeNull();
    expect(parseRegistration(null)).toBeNull();
  });

  it("registers again for another account or a new token", () => {
    const kept = { userId: "u1", token: TOKEN, id: "11111111-2222-4333-8444-555555555555" };
    expect(needsRegistration(null, "u1", TOKEN)).toBe(true);
    expect(needsRegistration(kept, "u1", TOKEN)).toBe(false);
    expect(needsRegistration(kept, "u2", TOKEN)).toBe(true);
    expect(needsRegistration(kept, "u1", "ExponentPushToken[zzzzzzzzzz]")).toBe(true);
  });

  it("knows an Expo push token (the backend's own pattern)", () => {
    expect(isExpoPushToken(TOKEN)).toBe(true);
    expect(isExpoPushToken("ExpoPushToken[abc_def-123]")).toBe(true);
    expect(isExpoPushToken("ExponentPushToken[]")).toBe(false);
    expect(isExpoPushToken("fcm:abc")).toBe(false);
  });
});

describe("registerThisPhone", () => {
  const wanted = jest.fn(() => Promise.resolve(true));
  beforeEach(() => wanted.mockClear());

  it("does nothing at all without a project id, or in Expo Go on Android", async () => {
    mockConstants.expoConfig = { extra: {} };
    expect(await registerThisPhone({ userId: "u1", channel, wanted })).toBe("blocked");
    mockConstants.expoConfig = { extra: { eas: { projectId: PROJECT } } };
    mockEnv.expoGo = true;
    expect(await registerThisPhone({ userId: "u1", channel, wanted })).toBe("blocked");
    expect(N.getPermissionsAsync).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it("makes the channel, asks once, then sends the token for this account", async () => {
    expect(await registerThisPhone({ userId: "u1", channel, wanted })).toBe("registered");
    expect(N.setNotificationChannelAsync).toHaveBeenCalledWith(
      "default",
      expect.objectContaining({ name: "Litiges", importance: 6, lockscreenVisibility: 0 }),
    );
    expect(N.setNotificationChannelAsync.mock.invocationCallOrder[0]).toBeLessThan(
      N.requestPermissionsAsync.mock.invocationCallOrder[0],
    );
    expect(N.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: PROJECT });
    expect(post).toHaveBeenCalledWith("/api/v1/me/push-devices", {
      body: { token: TOKEN, platform: "android" },
    });
    expect(parseRegistration(mockStore.get("tl_push_device"))).toEqual({
      userId: "u1",
      token: TOKEN,
      id: "11111111-2222-4333-8444-555555555555",
    });
    expect(mockStore.get("tl_push_asked")).toBe("1");

    // the same account again during this run: nothing sent
    N.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    expect(await registerThisPhone({ userId: "u1", channel, wanted })).toBe("kept");
    expect(post).toHaveBeenCalledTimes(1);

    // another account signs in on the phone: the token moves to it
    expect(await registerThisPhone({ userId: "u2", channel, wanted })).toBe("registered");
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("never asks when every group has push off", async () => {
    wanted.mockResolvedValueOnce(false);
    expect(await registerThisPhone({ userId: "u1", channel, wanted })).toBe("notWanted");
    expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(mockStore.has("tl_push_asked")).toBe(false);
  });

  it("asks once only, again when she switches push on", async () => {
    mockStore.set("tl_push_asked", "1");
    expect(await registerThisPhone({ userId: "u1", channel, wanted })).toBe("denied");
    expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(await registerThisPhone({ userId: "u1", channel, wanted, askAgain: true })).toBe(
      "registered",
    );
    expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("registers without asking when the permission is already given", async () => {
    N.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    expect(await registerThisPhone({ userId: "u1", channel, wanted })).toBe("registered");
    expect(wanted).not.toHaveBeenCalled();
  });

  it("fails quietly without a token (offline, no Firebase setup)", async () => {
    N.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    N.getExpoPushTokenAsync.mockRejectedValue(new Error("Default FirebaseApp is not initialized"));
    expect(await registerThisPhone({ userId: "u1", channel, wanted })).toBe("failed");
    expect(post).not.toHaveBeenCalled();
  });
});

describe("unregisterThisPhone", () => {
  it("stops the kept registration by its id, then forgets it", async () => {
    const kept = { userId: "u1", token: TOKEN, id: "11111111-2222-4333-8444-555555555555" };
    mockStore.set("tl_push_device", JSON.stringify(kept));
    await unregisterThisPhone();
    expect(del).toHaveBeenCalledWith("/api/v1/me/push-devices/{key}", {
      params: { path: { key: kept.id } },
    });
    expect(mockStore.has("tl_push_device")).toBe(false);
  });

  it("does nothing when nothing was registered, and never throws", async () => {
    await unregisterThisPhone();
    expect(del).not.toHaveBeenCalled();
    mockStore.set(
      "tl_push_device",
      JSON.stringify({ userId: "u1", token: TOKEN, id: "11111111-2222-4333-8444-555555555555" }),
    );
    del.mockRejectedValue(new Error("offline"));
    await expect(unregisterThisPhone()).resolves.toBeUndefined();
  });
});
