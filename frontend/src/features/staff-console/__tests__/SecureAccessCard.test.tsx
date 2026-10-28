// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";

import fr from "../../../../messages/fr.json";
import { SecureAccessCard } from "../components/SecureAccessCard";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function show(props: { emailCodeOn: boolean; firstSignIn: boolean }) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <SecureAccessCard {...props} onSetUp="/moderation/access" />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("SecureAccessCard", () => {
  it("shows nothing once the e-mail code is on", () => {
    const { container } = show({ emailCodeOn: true, firstSignIn: false });
    expect(container).toBeEmptyDOMElement();
  });
  it("asks to secure the access while the code is off, with the link to Mon accès", () => {
    show({ emailCodeOn: false, firstSignIn: false });
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(fr.staffConsole.secure.title);
    expect(screen.getByText(fr.staffConsole.secure.text)).toBeInTheDocument();
    expect(screen.getByTestId("secure-access-cta")).toHaveAttribute("href", "/moderation/access");
  });
  it("words the first sign-in differently", () => {
    show({ emailCodeOn: false, firstSignIn: true });
    expect(screen.getByText(fr.staffConsole.secure.first)).toBeInTheDocument();
    expect(screen.getByTestId("secure-access")).toHaveAttribute("data-first");
  });
});
