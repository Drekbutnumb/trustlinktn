import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { demoUser, renderChrome } from "./helpers";
import { UserMenu } from "../components/UserMenu";

// The menu links with next-intl's Link: pretend we are on the landing page.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useParams: () => ({ locale: "fr" }) };
});

// No network: the sign-out call is the feature's only API call.
vi.mock("../api", () => ({ logout: vi.fn(() => Promise.resolve()) }));

afterEach(cleanup);

/**
 * The masked number of `GET /me` is mono data: on /ar a bare `+216 •• ••• 107` is drawn group
 * by group from the right. It goes through the shared `Mono` (`dir="ltr"`, an isolate); jsdom
 * does not run the bidi algorithm, so the assertions are on the attribute.
 */
describe("UserMenu: the number is a left-to-right isolate", () => {
  it("named account: the name is plain text, the number line under it is Mono", () => {
    renderChrome(
      <div dir="rtl">
        <UserMenu user={demoUser} />
      </div>,
    );
    const trigger = screen.getByRole("button", { name: /Amira B\./ });
    expect(within(trigger).getByText("Amira B.")).not.toHaveAttribute("dir");
    // The account box: the shared Avatar primitive with the initials.
    const avatar = trigger.querySelector("[data-slot='avatar']");
    expect(avatar).toHaveTextContent("AB");
    expect(avatar).toHaveAttribute("aria-hidden", "true");

    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    const phone = within(menu).getByText(demoUser.phone);
    expect(phone).toHaveAttribute("dir", "ltr");
    expect(phone).toHaveClass("font-mono");
  });

  it("account without a name: the number shown as the name is Mono too, with the person icon", () => {
    const user = { ...demoUser, display_name: null };
    renderChrome(
      <div dir="rtl">
        <UserMenu user={user} />
      </div>,
    );
    const trigger = screen.getByRole("button", { name: user.phone });
    const name = within(trigger).getByText(user.phone);
    expect(name).toHaveAttribute("dir", "ltr");
    expect(name).toHaveClass("font-mono", "truncate");
    // A masked number has no letter: the avatar shows the icon, never digits.
    const avatar = trigger.querySelector("[data-slot='avatar']");
    expect(avatar).toHaveTextContent("");
    expect(avatar?.querySelector("svg")).not.toBeNull();

    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    for (const line of within(menu).getAllByText(user.phone)) {
      expect(line).toHaveAttribute("dir", "ltr");
    }
    expect(within(menu).getAllByText(user.phone)).toHaveLength(2);
  });
});
