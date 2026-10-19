import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { demoUser, renderChrome } from "./helpers";
import { UserMenu } from "../components/UserMenu";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useParams: () => ({ locale: "fr" }) };
});

vi.mock("../api", () => ({ logout: vi.fn(() => Promise.resolve()) }));

afterEach(cleanup);

describe("UserMenu: the number is a left-to-right isolate", () => {
  it("named account: the name is plain text, the number line under it is Mono", () => {
    renderChrome(
      <div dir="rtl">
        <UserMenu user={demoUser} />
      </div>,
    );
    const trigger = screen.getByRole("button", { name: /Amira B\./ });
    expect(within(trigger).getByText("Amira B.")).not.toHaveAttribute("dir");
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
