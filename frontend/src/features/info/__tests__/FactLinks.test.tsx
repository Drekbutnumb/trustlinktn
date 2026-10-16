import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthProvider, createAuthStore, type AuthUser } from "@/lib/auth";

import fr from "../../../../messages/fr.json";
import { FactLinks } from "../components/FactLinks";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/home", useParams: () => ({ locale: "fr" }) };
});

afterEach(cleanup);

const USER = { id: "u1", nickname: "amira", verified_store: false } as unknown as AuthUser;

function links(signedIn: boolean, props: Parameters<typeof FactLinks>[0] = {}) {
  const store = createAuthStore({ channel: false });
  if (signedIn) store.setSession({ accessToken: "t", user: USER });
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <AuthProvider store={store} restore={false}>
        <FactLinks {...props} />
      </AuthProvider>
    </NextIntlClientProvider>,
  );
}

describe("the footer line of the drawings", () => {
  it("links the three fact pages; 'Aide' is the public page for a visitor", () => {
    links(false);
    expect(screen.getByRole("link", { name: "Règles des litiges" })).toHaveAttribute(
      "href",
      "/rules",
    );
    expect(screen.getByRole("link", { name: "Confidentialité" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "Aide" })).toHaveAttribute("href", "/help");
    expect(screen.queryByText("Comment on vérifie")).not.toBeInTheDocument();
  });

  it("opens Paramètres › Aide when signed in", () => {
    links(true);
    expect(screen.getByRole("link", { name: "Aide" })).toHaveAttribute("href", "/settings/help");
  });

  it("starts with 'Comment on vérifie' and ends with the project line when asked", () => {
    links(false, { withHow: true, withCopy: true, as: "p" });
    const line = screen.getByTestId("fact-links");
    expect(line.tagName).toBe("P");
    expect(screen.getByRole("link", { name: "Comment on vérifie" })).toHaveAttribute(
      "href",
      "/#verif",
    );
    expect(line).toHaveTextContent(
      "Comment on vérifie · Règles des litiges · Confidentialité · Aide© 2026 TrustLinkTN · projet de fin d'études",
    );
  });
});
