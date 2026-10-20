// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { LoadState } from "@/components/ui";
import { ApiError } from "@/lib/api/errors";
import { isTransient, LoadFailure, Loaded, useLoad } from "@/lib/load";

import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";

function withWords(node: ReactNode, locale: "fr" | "ar" | "en" = "fr") {
  const messages = { fr, ar, en }[locale] as never;
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Africa/Tunis">
      {node}
    </NextIntlClientProvider>
  );
}

const down = new ApiError({ status: 503, code: "network_error", message: "down" });
const limited = new ApiError({
  status: 429,
  code: "rate_limited",
  message: "slow",
  retryAfterSeconds: 2,
});
const missing = new ApiError({ status: 404, code: "not_found", message: "gone" });

describe("LoadState", () => {
  const words = { title: "T", text: "X", retryLabel: "Again", onRetry: () => {} };

  it("shows the skeleton, then the failure with its retry, then the content", () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <LoadState status="loading" skeleton={<p>wait</p>} {...words} onRetry={onRetry}>
        <p>done</p>
      </LoadState>,
    );
    expect(screen.getByText("wait")).toBeInTheDocument();
    rerender(
      <LoadState status="error" skeleton={<p>wait</p>} {...words} onRetry={onRetry}>
        <p>done</p>
      </LoadState>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("T");
    fireEvent.click(screen.getByRole("button", { name: "Again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(
      <LoadState status="ready" skeleton={<p>wait</p>} {...words} onRetry={onRetry}>
        <p>done</p>
      </LoadState>,
    );
    expect(screen.getByText("done")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("isTransient", () => {
  it("is true for a dead, a refused or a rate-limited API, never for a missing page", () => {
    expect(isTransient(down)).toBe(true);
    expect(isTransient(limited)).toBe(true);
    expect(isTransient(new TypeError("Failed to fetch"))).toBe(true);
    expect(isTransient(new ApiError({ status: 500, code: "internal_error", message: "" }))).toBe(
      true,
    );
    expect(isTransient(missing)).toBe(false);
    expect(isTransient(new ApiError({ status: 403, code: "forbidden", message: "" }))).toBe(false);
  });
});

describe("LoadFailure", () => {
  it.each(["fr", "ar", "en"] as const)("names the failure and offers to retry (%s)", (locale) => {
    const catalog = { fr, ar, en }[locale];
    const onRetry = vi.fn();
    render(withWords(<LoadFailure error={limited} onRetry={onRetry} />, locale));
    expect(screen.getByRole("alert")).toHaveTextContent(catalog.errors.generic.title);
    expect(screen.getByRole("alert")).toHaveTextContent(catalog.errors.codes.rate_limited);
    fireEvent.click(screen.getByRole("button", { name: catalog.common.actions.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("says the connection failed when the network is down", () => {
    render(withWords(<LoadFailure error={new TypeError("Failed to fetch")} onRetry={() => {}} />));
    expect(screen.getByRole("alert")).toHaveTextContent(fr.errors.network);
  });
});

function Probe({ load }: { load: () => Promise<string> }) {
  const state = useLoad(load);
  return (
    <Loaded load={state} skeleton={<p>wait</p>}>
      <p>{state.data}</p>
    </Loaded>
  );
}

describe("useLoad + Loaded", () => {
  it("loads, fails, and comes back when the retry succeeds", async () => {
    const load = vi.fn<() => Promise<string>>();
    load.mockRejectedValueOnce(down).mockResolvedValueOnce("hello");
    render(withWords(<Probe load={load} />));
    expect(screen.getByText("wait")).toBeInTheDocument();
    const retry = await screen.findByRole("button", { name: fr.common.actions.retry });
    await act(async () => {
      fireEvent.click(retry);
    });
    await waitFor(() => expect(screen.getByText("hello")).toBeInTheDocument());
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
