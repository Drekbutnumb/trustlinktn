// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import type { components } from "@/lib/api/schema";

import { RequireAuth, safeNextPath, signInHref, useRequireAuth } from "../guard";
import { AuthProvider } from "../provider";
import { createAuthStore } from "../session";

const replace = vi.fn();
let currentPath = "/claims";

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => currentPath,
}));

const ME: components["schemas"]["MeOut"] = {
  id: "u1",
  phone: "+216 ** *** *56",
  role: "user",
  status: "active",
  display_name: "Amira B.",
  nickname: null,
  full_name: null,
  email: null,
  email_verified: false,
  account_type: null,
  has_password: false,
  language: "fr",
  verified_store: false,
  represented_carriers: [],
  unread_notifications: 0,
  preferences: { personalization: true },
};

function renderGuarded(
  store: ReturnType<typeof createAuthStore>,
  props: Partial<ComponentProps<typeof RequireAuth>> = {},
) {
  return render(
    <AuthProvider store={store} restore={false}>
      <RequireAuth fallback={<p>checking</p>} denied={<p>denied</p>} {...props}>
        <p>secret</p>
      </RequireAuth>
    </AuthProvider>,
  );
}

afterEach(() => {
  cleanup();
  replace.mockReset();
  currentPath = "/claims";
  window.history.replaceState(null, "", "/");
});

describe("safeNextPath / signInHref", () => {
  it("keeps same-app paths and refuses anything else", () => {
    expect(safeNextPath("/claims?tab=open")).toBe("/claims?tab=open");
    expect(safeNextPath("/")).toBe("/");
    expect(safeNextPath("")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("https://evil.test/x")).toBe("/");
    expect(safeNextPath("//evil.test/x")).toBe("/");
    expect(safeNextPath("/\\evil.test")).toBe("/");
    expect(safeNextPath("javascript:alert(1)")).toBe("/");
  });

  it("builds /sign-in?next= with the path encoded once", () => {
    expect(signInHref("/claims?tab=open")).toBe("/sign-in?next=%2Fclaims%3Ftab%3Dopen");
    expect(signInHref("/")).toBe("/sign-in");
    expect(signInHref("https://evil.test")).toBe("/sign-in");
    expect(signInHref("/x", "/auth")).toBe("/auth?next=%2Fx");
  });
});

describe("RequireAuth", () => {
  it("shows the fallback while the session restores, then the children once signed in", async () => {
    const store = createAuthStore({ channel: false });
    renderGuarded(store);
    expect(screen.getByText("checking")).toBeInTheDocument();
    expect(screen.queryByText("secret")).toBeNull();
    expect(replace).not.toHaveBeenCalled();

    store.setSession({ accessToken: "t", user: ME });
    await screen.findByText("secret");
  });

  it("redirects a signed-out visitor to /sign-in?next=<current page with its query>", async () => {
    const store = createAuthStore({ channel: false });
    currentPath = "/claims";
    window.history.replaceState(null, "", "/claims?tab=open");
    renderGuarded(store);
    store.markSignedOut();
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/sign-in?next=%2Fclaims%3Ftab%3Dopen"),
    );
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.queryByText("checking")).toBeNull();
  });

  it("does not redirect when told not to (the caller renders its own gate)", async () => {
    const store = createAuthStore({ channel: false });
    store.markSignedOut();
    renderGuarded(store, { redirect: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(replace).not.toHaveBeenCalled();
  });

  it("checks roles and flags against /me and renders `denied` instead of redirecting", async () => {
    const store = createAuthStore({ channel: false });
    store.setSession({ accessToken: "t", user: ME });
    renderGuarded(store, { roles: ["moderator", "admin"] });
    await screen.findByText("denied");
    expect(replace).not.toHaveBeenCalled();
    cleanup();

    store.setUser({ ...ME, role: "moderator" });
    renderGuarded(store, { roles: ["moderator", "admin"] });
    await screen.findByText("secret");
    cleanup();

    renderGuarded(store, { verifiedStore: true });
    await screen.findByText("denied");
    cleanup();

    store.setUser({ ...ME, verified_store: true, represented_carriers: ["colisexpress"] });
    renderGuarded(store, { verifiedStore: true, carrier: true });
    await screen.findByText("secret");
  });

  it("waits for /me before deciding a role requirement", () => {
    const store = createAuthStore({ channel: false });
    store.setToken("t"); // signed in, profile not loaded yet
    let result: ReturnType<typeof useRequireAuth> | null = null;
    function Probe() {
      result = useRequireAuth({ roles: ["admin"] }, { redirect: false });
      return null;
    }
    render(
      <AuthProvider store={store} restore={false}>
        <Probe />
      </AuthProvider>,
    );
    expect(result).toMatchObject({ state: "loading", isChecking: true, isAllowed: false });
    expect((result as unknown as ReturnType<typeof useRequireAuth>).signInHref).toBe(
      "/sign-in?next=%2Fclaims",
    );
  });
});
