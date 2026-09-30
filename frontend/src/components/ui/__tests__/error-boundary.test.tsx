// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { ErrorBoundary, ErrorFallback } from "../error-boundary";

/** Throws while `boom.current` is set, renders its text otherwise. */
const boom: { current: unknown } = { current: null };

function Island({ text = "console" }: { text?: string }) {
  if (boom.current !== null) throw boom.current;
  return <p>{text}</p>;
}

beforeEach(() => {
  boom.current = null;
  // React logs every error a boundary catches: expected here, so keep the output clean.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("ErrorBoundary", () => {
  it("renders its children while nothing fails", () => {
    const onError = vi.fn();
    render(
      <ErrorBoundary fallback={<p>fallback</p>} onError={onError}>
        <Island />
      </ErrorBoundary>,
    );
    expect(screen.getByText("console")).toBeInTheDocument();
    expect(screen.queryByText("fallback")).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("shows the fallback instead of unmounting the page, and reports the error once", () => {
    boom.current = new Error("render failed");
    const onError = vi.fn();
    render(
      <div>
        <p>reste de la page</p>
        <ErrorBoundary fallback={<p>fallback</p>} onError={onError}>
          <Island />
        </ErrorBoundary>
      </div>,
    );
    expect(screen.getByText("fallback")).toBeInTheDocument();
    expect(screen.getByText("reste de la page")).toBeInTheDocument();
    expect(screen.queryByText("console")).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
    const [error, info] = onError.mock.calls[0] as [Error, React.ErrorInfo];
    expect(error.message).toBe("render failed");
    expect(info.componentStack).toContain("Island");
  });

  it("gives the fallback function the error and a reset that renders the children again", () => {
    boom.current = new Error("render failed");
    const onReset = vi.fn();
    render(
      <ErrorBoundary
        onReset={onReset}
        fallback={({ error, reset }) => (
          <button type="button" onClick={reset}>
            réessayer après « {error.message} »
          </button>
        )}
      >
        <Island />
      </ErrorBoundary>,
    );
    const retry = screen.getByRole("button", { name: "réessayer après « render failed »" });

    // Still failing: the fallback comes back.
    fireEvent.click(retry);
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button")).toBeInTheDocument();

    boom.current = null;
    fireEvent.click(screen.getByRole("button"));
    expect(onReset).toHaveBeenCalledTimes(2);
    expect(screen.getByText("console")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("resets by itself when a reset key changes, and only then", () => {
    boom.current = new Error("render failed");
    const onReset = vi.fn();
    const tree = (key: string, label: string) => (
      <ErrorBoundary fallback={<p>fallback</p>} resetKeys={[key]} onReset={onReset}>
        <Island text={label} />
      </ErrorBoundary>
    );
    const { rerender } = render(tree("instagram.com/chic.store.demo", "a"));
    expect(screen.getByText("fallback")).toBeInTheDocument();

    boom.current = null;
    rerender(tree("instagram.com/chic.store.demo", "b"));
    expect(screen.getByText("fallback")).toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();

    rerender(tree("tiktok.com/@bestdeals.tn.demo", "c"));
    expect(screen.getByText("c")).toBeInTheDocument();
    expect(screen.queryByText("fallback")).toBeNull();
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("turns a thrown non-Error into an Error that keeps the value as its cause", () => {
    boom.current = "plain string";
    let caught: Error | null = null;
    render(
      <ErrorBoundary
        fallback={({ error }) => {
          caught = error;
          return <p>fallback</p>;
        }}
      >
        <Island />
      </ErrorBoundary>,
    );
    expect(caught).toBeInstanceOf(Error);
    expect((caught as unknown as Error).message).toBe("plain string");
    expect((caught as unknown as Error).cause).toBe("plain string");
  });
});

describe("ErrorFallback", () => {
  it("is an alert with the caller's copy and no button unless asked", () => {
    render(<ErrorFallback title="Une erreur est survenue" text="Réessayez dans un instant." />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("data-slot", "empty-state");
    expect(alert.className).toContain("border-red-line");
    expect(alert).toHaveTextContent("Une erreur est survenue");
    expect(alert).toHaveTextContent("Réessayez dans un instant.");
    expect(alert.querySelector('[data-slot="empty-state-icon"] svg')).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(alert.querySelector('[data-slot="error-details"]')).toBeNull();
  });

  it("shows the retry button and extra actions", () => {
    const onRetry = vi.fn();
    render(
      <ErrorFallback
        title="Une erreur est survenue"
        retryLabel="Réessayer"
        onRetry={onRetry}
        actions={<a href="#home">Retour à l&apos;accueil</a>}
      />,
    );
    const retry = screen.getByRole("button", { name: "Réessayer" });
    expect(retry).toHaveAttribute("data-slot", "error-retry");
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Retour à l'accueil" })).toBeInTheDocument();
  });

  it("accepts its own icon", () => {
    render(<ErrorFallback title="Titre" icon={<svg data-testid="own-icon" />} />);
    const box = screen.getByRole("alert").querySelector('[data-slot="empty-state-icon"]');
    expect(box?.contains(screen.getByTestId("own-icon"))).toBe(true);
    expect(box?.querySelectorAll("svg")).toHaveLength(1);
  });

  it("shows the error text in development builds only", () => {
    const error = new TypeError("store is undefined");
    const { unmount } = render(<ErrorFallback title="Titre" error={error} />);
    expect(
      screen.getByRole("alert").querySelector('[data-slot="error-details"]'),
    ).toHaveTextContent("TypeError: store is undefined");
    unmount();

    vi.stubEnv("NODE_ENV", "production");
    render(<ErrorFallback title="Titre" error={error} />);
    const alert = screen.getByRole("alert");
    expect(alert.querySelector('[data-slot="error-details"]')).toBeNull();
    expect(alert).not.toHaveTextContent("store is undefined");
  });

  it("works as the fallback of an ErrorBoundary", () => {
    boom.current = new Error("render failed");
    render(
      <ErrorBoundary
        fallback={({ error, reset }) => (
          <ErrorFallback
            title="Une erreur est survenue"
            retryLabel="Réessayer"
            onRetry={reset}
            error={error}
          />
        )}
      >
        <Island />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Une erreur est survenue");
    boom.current = null;
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("console")).toBeInTheDocument();
  });
});
