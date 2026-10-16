import { act, renderHook } from "@testing-library/react-native";

import { ROUTES } from "@/lib/routes";

import {
  badgeIsHot,
  hubMenuFor,
  menuFor,
  menuTarget,
  ownProfileHref,
  type MenuItem,
} from "../data";
import { useRefocus } from "../useRefocus";

let mockFocus: (() => void) | null = null;

// Expo Router's focus effect: runs on mount like the real one; `mockFocus()` is a later focus.
jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    useFocusEffect: (effect: () => void) => {
      React.useEffect(() => {
        mockFocus = effect;
        effect();
      }, [effect]);
    },
  };
});

describe("the Profil tab's account menu", () => {
  it("starts with the notifications (the website's bell), then the website's left menu", () => {
    expect(hubMenuFor("buyer", false).map((m) => m.id)).toEqual([
      "notifications",
      ...menuFor("buyer", false).map((m) => m.id),
    ]);
    expect(hubMenuFor("store", true).map((m) => m.id)).toEqual([
      "notifications",
      "disputes",
      "dashboard",
      "messages",
      "saved",
      "settings",
      "moderation",
    ]);
  });

  it("gives a guest no menu", () => {
    expect(hubMenuFor("guest", false)).toEqual([]);
    expect(hubMenuFor("guest", true)).toEqual([]);
  });

  it("counts the unread notifications on their row, in red", () => {
    const row = hubMenuFor("buyer", false)[0]!;
    expect(row.href).toBe(ROUTES.notifications);
    expect(row.badge).toBe("notifications_unread");
    expect(badgeIsHot(row.badge!)).toBe(true);
    expect(badgeIsHot("saved_unseen")).toBe(false);
  });
});

describe("where a menu row opens", () => {
  const moderation = hubMenuFor("buyer", true).find((m) => m.id === "moderation") as MenuItem;

  it("opens the moderator pages on the website (the app has none)", () => {
    expect(moderation.web).toBe(true);
    expect(menuTarget(moderation, "http://127.0.0.1:3000/")).toEqual({
      kind: "web",
      url: `http://127.0.0.1:3000${ROUTES.moderation}`,
    });
  });

  it("opens every other row in the app", () => {
    for (const item of hubMenuFor("store", true).filter((m) => m.id !== "moderation")) {
      expect(menuTarget(item, "http://127.0.0.1:3000")).toEqual({ kind: "app", href: item.href });
    }
  });
});

describe("Profil, her own profile", () => {
  it("opens her public page by her nickname, else Paramètres > Compte (never a name or a phone)", () => {
    expect(ownProfileHref({ nickname: "amira" })).toBe("/profile/amira");
    expect(ownProfileHref({ nickname: null })).toBe("/settings/account");
    expect(ownProfileHref({ nickname: "" } as never)).toBe("/settings/account");
    expect(ownProfileHref(null)).toBeNull();
  });
});

describe("useRefocus", () => {
  beforeEach(() => {
    mockFocus = null;
  });

  it("does nothing on the first focus, then runs on each focus back", async () => {
    const first = jest.fn();
    const { rerender } = await renderHook(({ cb }: { cb: () => void }) => useRefocus(cb), {
      initialProps: { cb: first },
    });
    expect(first).not.toHaveBeenCalled();

    await act(() => mockFocus?.());
    expect(first).toHaveBeenCalledTimes(1);

    // the latest callback runs (the screen's current state), without a new focus effect
    const second = jest.fn();
    await rerender({ cb: second });
    expect(second).not.toHaveBeenCalled();
    await act(() => mockFocus?.());
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });
});
