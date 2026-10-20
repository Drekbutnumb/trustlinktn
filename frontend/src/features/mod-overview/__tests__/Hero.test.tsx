// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { ApiError } from "@/lib/api";

import fr from "../../../../messages/fr.json";
import { Hero } from "../components/Hero";
import { QUEUES } from "../data";
import type { QueueSlots, Slot } from "../hooks";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  getTimeseries: vi.fn(() => new Promise(() => undefined)),
}));

const failed = {
  state: "error",
  error: new ApiError({ status: 503, code: "service_unavailable", message: "down" }),
} as const;

function show(slots: QueueSlots) {
  const none = { state: "loading" } as Slot<never>;
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <Hero slots={slots} mine={none} briefing={none} now={Date.now()} round={0} admin={false} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("Hero", () => {
  it("shows a placeholder while a queue is still loading", () => {
    const { container } = show(Object.fromEntries(QUEUES.map((q) => [q.id, { state: "loading" }])));
    expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
  });

  it("never stays a placeholder, nor says nothing waits, when every queue failed", () => {
    const { container } = show(Object.fromEntries(QUEUES.map((q) => [q.id, failed])));
    expect(container.querySelector('[data-slot="skeleton"]')).toBeNull();
    expect(screen.queryByTestId("overview-headline")).toBeNull();
  });
});
