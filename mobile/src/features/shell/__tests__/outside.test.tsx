/**
 * What reaches the app from outside its screens: a push notification (quiet while the app is open,
 * a tap opens its page, the phone registers for the account signed in and stops before a
 * sign-out) and a share from another app (a link opens Vérifier, files go to a claim's proofs).
 */
import { act, render } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { beforeSignOut } from "@/lib/api";
import { createAuthStore, type AuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import * as push from "@/lib/push";
import { takeSharedFiles } from "@/lib/share";
import { ThemeProvider } from "@/theme";

import { PushBridge } from "../components/PushBridge";
import { ShareReceiver } from "../components/ShareReceiver";
import { openPath } from "../openPath";

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  getItem: (key: string) => (key === "tl_locale" ? "fr" : null),
  setItem: () => undefined,
  removeItem: () => undefined,
}));

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));
jest.mock("../openPath", () => ({ openPath: jest.fn() }));
jest.mock("@/lib/runtime", () => ({ inExpoGo: () => false }));

const mockShare: { value: Record<string, unknown> } = {
  value: { hasShareIntent: false, shareIntent: {}, resetShareIntent: jest.fn() },
};
const mockUseShareIntent = jest.fn((_options: unknown) => mockShare.value);
jest.mock("expo-share-intent", () => ({
  useShareIntent: (options: unknown) => mockUseShareIntent(options),
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    beforeSignOut: jest.fn(() => () => undefined),
    onCallDone: jest.fn(() => () => undefined),
    countersResourceFor: () => ({ reload: () => Promise.resolve(null) }),
  };
});

// the phone's module of notifications, with its listeners kept to fire them
const listeners: Record<string, (value: unknown) => void> = {};
const mockN = {
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
  getLastNotificationResponse: jest.fn((): unknown => null),
  clearLastNotificationResponse: jest.fn(),
  addNotificationReceivedListener: jest.fn((fn: (v: unknown) => void) => {
    listeners.received = fn;
    return { remove: jest.fn() };
  }),
  addNotificationResponseReceivedListener: jest.fn((fn: (v: unknown) => void) => {
    listeners.response = fn;
    return { remove: jest.fn() };
  }),
  addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
};
jest.mock("@/lib/push", () => {
  const rules = jest.requireActual<typeof import("@/lib/push/rules")>("@/lib/push/rules");
  return {
    ...rules,
    pushBlockerNow: jest.fn(() => null),
    loadNotifications: jest.fn(() => Promise.resolve(mockN)),
    quietInForeground: jest.fn(),
    ensureChannel: jest.fn(() => Promise.resolve()),
    registerThisPhone: jest.fn(() => Promise.resolve("registered")),
    unregisterThisPhone: jest.fn(() => Promise.resolve()),
    forgetRegistration: jest.fn(),
    pushLog: jest.fn(),
  };
});

const pushMock = push as unknown as Record<
  | "pushBlockerNow"
  | "loadNotifications"
  | "quietInForeground"
  | "registerThisPhone"
  | "unregisterThisPhone"
  | "forgetRegistration",
  jest.Mock
>;
const open = openPath as jest.Mock;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function app(store: AuthStore, children: ReactNode) {
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(
      ThemeProvider,
      null,
      createElement(
        I18nProvider,
        null,
        createElement(
          AuthContext.Provider,
          { value: store },
          createElement(ToastProvider, null, children),
        ),
      ),
    ),
  );
}

function signedIn(id: string): AuthStore {
  const store = createAuthStore({ channel: false });
  store.setSession({ accessToken: "t", user: { id } as AuthUser });
  return store;
}

const os = Platform.OS;
function setOS(value: string) {
  Object.defineProperty(Platform, "OS", { value, configurable: true, writable: true });
}

beforeEach(() => {
  open.mockClear();
  for (const fn of Object.values(pushMock)) if (jest.isMockFunction(fn)) fn.mockClear();
  pushMock.pushBlockerNow.mockReturnValue(null);
  mockN.getLastNotificationResponse.mockReturnValue(null);
  mockN.clearLastNotificationResponse.mockClear();
  mockUseShareIntent.mockClear();
});

afterAll(() => setOS(os));

const flush = () => act(async () => {});

describe("PushBridge", () => {
  it("registers the phone for the account signed in, quiet while the app is open", async () => {
    await render(app(signedIn("u1"), createElement(PushBridge)));
    await flush();
    expect(pushMock.quietInForeground).toHaveBeenCalledWith(mockN);
    expect(pushMock.registerThisPhone).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", askAgain: false }),
    );
    const { channel } = pushMock.registerThisPhone.mock.calls[0][0] as {
      channel: push.PushChannel;
    };
    expect(channel.name).toBe("Litiges, commandes et messages");
  });

  it("stops the phone before a sign-out leaves", async () => {
    await render(app(signedIn("u1"), createElement(PushBridge)));
    await flush();
    const hook = (beforeSignOut as jest.Mock).mock.calls.at(-1)?.[0] as () => Promise<void>;
    await hook();
    expect(pushMock.unregisterThisPhone).toHaveBeenCalledTimes(1);
  });

  it("registers again when another account signs in on the phone", async () => {
    const store = signedIn("u1");
    await render(app(store, createElement(PushBridge)));
    await flush();
    await act(async () => {
      store.setSession({ accessToken: "t2", user: { id: "u2" } as AuthUser });
    });
    await flush();
    const users = pushMock.registerThisPhone.mock.calls.map(
      (c) => (c[0] as { userId: string }).userId,
    );
    expect(users).toEqual(["u1", "u2"]);
  });

  it("a tap opens its page, also the tap that started the app", async () => {
    mockN.getLastNotificationResponse.mockReturnValue({
      actionIdentifier: mockN.DEFAULT_ACTION_IDENTIFIER,
      notification: { request: { content: { data: { url: "/orders/o1", kind: "x" } } } },
    });
    await render(app(signedIn("u1"), createElement(PushBridge)));
    await flush();
    expect(open).toHaveBeenCalledWith("/orders/o1");
    expect(mockN.clearLastNotificationResponse).toHaveBeenCalled();

    await act(async () => {
      listeners.response({
        actionIdentifier: mockN.DEFAULT_ACTION_IDENTIFIER,
        notification: { request: { content: { data: { url: "https://evil.example/" } } } },
      });
      listeners.response({
        actionIdentifier: mockN.DEFAULT_ACTION_IDENTIFIER,
        notification: { request: { content: { data: { url: "/messages?c=c9" } } } },
      });
    });
    expect(open.mock.calls).toEqual([["/orders/o1"], ["/messages?c=c9"]]);
  });

  it("does nothing on a build that gets no pushes", async () => {
    pushMock.pushBlockerNow.mockReturnValue("noProjectId");
    await render(app(signedIn("u1"), createElement(PushBridge)));
    await flush();
    expect(pushMock.loadNotifications).not.toHaveBeenCalled();
    expect(pushMock.registerThisPhone).not.toHaveBeenCalled();
  });

  it("forgets the registration once signed out", async () => {
    const store = createAuthStore({ channel: false });
    store.markSignedOut({ broadcast: false });
    await render(app(store, createElement(PushBridge)));
    await flush();
    expect(pushMock.forgetRegistration).toHaveBeenCalled();
    expect(pushMock.registerThisPhone).not.toHaveBeenCalled();
  });
});

describe("ShareReceiver", () => {
  const reset = jest.fn();
  const guest = () => {
    const store = createAuthStore({ channel: false });
    store.markSignedOut({ broadcast: false });
    return store;
  };

  beforeEach(() => {
    reset.mockClear();
    setOS("android");
  });

  it("a shared link opens Vérifier with it", async () => {
    mockShare.value = {
      hasShareIntent: true,
      shareIntent: { type: "weburl", webUrl: "https://www.instagram.com/chic.tn/", files: null },
      resetShareIntent: reset,
    };
    await render(app(guest(), createElement(ShareReceiver)));
    expect(open).toHaveBeenCalledWith(
      `/check?q=${encodeURIComponent("https://www.instagram.com/chic.tn/")}`,
    );
    expect(reset).toHaveBeenCalled();
    expect(mockUseShareIntent).toHaveBeenCalledWith(expect.objectContaining({ disabled: false }));
  });

  it("shared pictures wait for a new claim's proofs", async () => {
    mockShare.value = {
      hasShareIntent: true,
      shareIntent: {
        type: "media",
        files: [
          {
            path: "file:///cache/shot.png",
            mimeType: "image/png",
            fileName: "shot.png",
            size: 10,
            width: 100,
            height: 200,
            duration: null,
          },
        ],
        webUrl: null,
      },
      resetShareIntent: reset,
    };
    await render(app(guest(), createElement(ShareReceiver)));
    expect(open).toHaveBeenCalledWith("/disputes/new");
    expect(takeSharedFiles().map((f) => f.uri)).toEqual(["file:///cache/shot.png"]);
  });

  it("stays off where there is no share target (iOS for now)", async () => {
    setOS("ios");
    mockShare.value = { hasShareIntent: false, shareIntent: {}, resetShareIntent: reset };
    await render(app(guest(), createElement(ShareReceiver)));
    expect(mockUseShareIntent).toHaveBeenCalledWith(expect.objectContaining({ disabled: true }));
    expect(open).not.toHaveBeenCalled();
  });
});
