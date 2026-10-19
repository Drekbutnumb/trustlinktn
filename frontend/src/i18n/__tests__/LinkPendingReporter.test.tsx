import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Link } from "@/i18n/navigation";
import { isNavigationPending, settleOrphanedLinks } from "@/lib/navigation-pending";

import { LinkPendingReporter } from "../LinkPendingReporter";

const status = vi.hoisted(() => ({ pending: false }));

vi.mock("next/link", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/link")>()),
  useLinkStatus: () => ({ pending: status.pending }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/",
  useParams: () => ({ locale: "fr" }),
}));

beforeEach(() => {
  status.pending = false;
});

afterEach(() => {
  cleanup();
  settleOrphanedLinks();
});

describe("LinkPendingReporter", () => {
  it("renders nothing", () => {
    const { container } = render(<LinkPendingReporter />);
    expect(container).toBeEmptyDOMElement();
  });

  it("writes its link's status to the store: pending when the navigation starts, idle when it ends", () => {
    const { rerender } = render(<LinkPendingReporter />);
    expect(isNavigationPending()).toBe(false);

    status.pending = true;
    rerender(<LinkPendingReporter />);
    expect(isNavigationPending()).toBe(true);

    status.pending = false;
    rerender(<LinkPendingReporter />);
    expect(isNavigationPending()).toBe(false);
  });

  it("keeps the navigation pending when its link unmounts mid-way, until the new location settles it", () => {
    status.pending = true;
    const { unmount } = render(<LinkPendingReporter />);
    expect(isNavigationPending()).toBe(true);

    unmount();
    expect(isNavigationPending()).toBe(true);

    settleOrphanedLinks();
    expect(isNavigationPending()).toBe(false);
  });

  it("leaves nothing behind when a link that is not pending unmounts", () => {
    const { unmount } = render(<LinkPendingReporter />);
    unmount();
    expect(isNavigationPending()).toBe(false);
  });

  it("counts each link apart: the line stays while another link is still pending", () => {
    status.pending = true;
    const first = render(<LinkPendingReporter />);
    render(<LinkPendingReporter />);

    status.pending = false;
    first.rerender(<LinkPendingReporter />);
    expect(isNavigationPending()).toBe(true);
  });
});

describe("Link (@/i18n/navigation)", () => {
  function renderLink(ref?: React.Ref<HTMLAnchorElement>) {
    return render(
      <NextIntlClientProvider locale="fr" messages={{}} timeZone="Africa/Tunis">
        <Link ref={ref} href="/sign-up" className="cta" data-slot="cta">
          Créer un compte
        </Link>
      </NextIntlClientProvider>,
    );
  }

  it("is still next-intl's link: localized href, props and ref reach the <a>, no extra DOM", () => {
    const ref = createRef<HTMLAnchorElement>();
    renderLink(ref);

    const link = screen.getByRole("link", { name: "Créer un compte" });
    expect(link).toHaveAttribute("href", "/sign-up");
    expect(link).toHaveClass("cta");
    expect(link).toHaveAttribute("data-slot", "cta");
    expect(ref.current).toBe(link);
    expect(link.childNodes).toHaveLength(1);
    expect(link.textContent).toBe("Créer un compte");
  });

  it("carries the reporter: its pending navigation lights the scan line", () => {
    status.pending = true;
    renderLink();
    expect(isNavigationPending()).toBe(true);
  });
});
