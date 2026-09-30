// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import {
  createToastStore,
  Toaster,
  ToastStoreProvider,
  TOAST_DURATION,
  TOAST_ERROR_DURATION,
  useToast,
  type ToastStore,
} from "../toast";

function stubReducedMotion() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

let store: ToastStore;

/** Every toast in the stack (the <li> carries role status / alert, not listitem). */
function toasts(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-slot="toast"]'));
}

/** A dismissed toast leaves the DOM on the next animation frame (exit animation, 0 ms). */
async function flushExit() {
  await act(async () => {
    vi.advanceTimersByTime(100);
  });
}

// One fake clock for the whole file: motion schedules its animation frames on the
// clock that is current when the first animation starts, so switching clocks between
// tests would strand a pending frame and leave exiting toasts in the DOM.
beforeAll(() => {
  vi.useFakeTimers();
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  stubReducedMotion();
  store = createToastStore();
});

afterEach(() => {
  cleanup();
  act(() => {
    vi.runOnlyPendingTimers();
  });
  vi.unstubAllGlobals();
});

function Pusher() {
  const { toast } = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast({ title: "Copié" })}>
        neutral
      </button>
      <button
        type="button"
        onClick={() => toast.error("Erreur interne", { description: "Réessayez." })}
      >
        error
      </button>
      <button
        type="button"
        onClick={() => toast.success("Envoyé", { action: { label: "Annuler", onClick: () => {} } })}
      >
        success
      </button>
    </div>
  );
}

function renderToaster() {
  return render(
    <ToastStoreProvider store={store}>
      <Pusher />
      <Toaster closeLabel="Fermer" label="Notifications" />
    </ToastStoreProvider>,
  );
}

describe("Toast", () => {
  it("renders a polite live region before any toast exists", async () => {
    renderToaster();
    const region = screen.getByRole("region", { name: "Notifications" });
    const list = region.querySelector("ol");
    expect(list).toHaveAttribute("aria-live", "polite");
    expect(list?.children).toHaveLength(0);
  });

  it("stacks toasts in order, with status / alert roles and the variant icons", async () => {
    renderToaster();
    fireEvent.click(screen.getByRole("button", { name: "neutral" }));
    fireEvent.click(screen.getByRole("button", { name: "error" }));
    fireEvent.click(screen.getByRole("button", { name: "success" }));

    const items = toasts();
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Copié");
    expect(items[0]).toHaveAttribute("role", "status");
    expect(items[1]).toHaveAttribute("role", "alert");
    expect(items[1]).toHaveAttribute("data-variant", "error");
    expect(items[1]).toHaveTextContent("Réessayez.");
    expect(items[2]).toHaveAttribute("data-variant", "success");
    expect(items[2].querySelector('[data-slot="toast-icon"] svg')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Annuler" })).toBeInTheDocument();
    // Every toast has the close button named from the messages.
    expect(screen.getAllByRole("button", { name: "Fermer" })).toHaveLength(3);
  });

  it("auto-dismisses after its duration (longer for errors) and stays when closed by hand", async () => {
    renderToaster();
    fireEvent.click(screen.getByRole("button", { name: "neutral" }));
    fireEvent.click(screen.getByRole("button", { name: "error" }));
    expect(toasts()).toHaveLength(2);

    await act(async () => {
      vi.advanceTimersByTime(TOAST_DURATION);
    });
    await flushExit();
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]).toHaveTextContent("Erreur interne");

    await act(async () => {
      vi.advanceTimersByTime(TOAST_ERROR_DURATION - TOAST_DURATION);
    });
    await flushExit();
    expect(toasts()[0] ?? null).toBeNull();
  });

  it("closes from the X button, calls onDismiss, and the action button dismisses too", async () => {
    const onDismiss = vi.fn();
    const onAction = vi.fn();
    renderToaster();
    await act(async () => {
      store.add({ title: "Un", onDismiss });
      store.add({ title: "Deux", action: { label: "Voir", onClick: onAction } });
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Fermer" })[0]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    await flushExit();
    expect(toasts()).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Voir" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    await flushExit();
    expect(toasts()[0] ?? null).toBeNull();
  });

  it("pauses the timers while the pointer is over the stack", async () => {
    renderToaster();
    await act(async () => {
      store.add({ title: "Pause", duration: 1000 });
    });
    const region = screen.getByRole("region", { name: "Notifications" });
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.pointerEnter(region);
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(toasts()[0]).toBeInTheDocument();
    fireEvent.pointerLeave(region);
    await act(async () => {
      vi.advanceTimersByTime(399);
    });
    expect(toasts()[0]).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(2);
    });
    await flushExit();
    expect(toasts()[0] ?? null).toBeNull();
  });

  it("keeps a sticky toast (duration 0) and updates it in place (promise flow)", async () => {
    renderToaster();
    let resolve: (v: string) => void = () => {};
    const promise = new Promise<string>((r) => {
      resolve = r;
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ToastStoreProvider store={store}>{children}</ToastStoreProvider>
    );
    const { toast } = renderHook(() => useToast(), { wrapper }).result.current;
    await act(async () => {
      void toast.promise(promise, {
        loading: { title: "Envoi…" },
        success: (v) => ({ title: `Envoyé ${v}` }),
        error: { title: "Échec" },
      });
    });
    expect(toasts()[0]).toHaveAttribute("data-variant", "loading");
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(toasts()[0]).toHaveTextContent("Envoi…");

    await act(async () => {
      resolve("ok");
      await promise;
    });
    const item = toasts()[0];
    expect(item).toHaveAttribute("data-variant", "success");
    expect(item).toHaveTextContent("Envoyé ok");
    await act(async () => {
      vi.advanceTimersByTime(TOAST_DURATION);
    });
    await flushExit();
    expect(toasts()[0] ?? null).toBeNull();
  });

  it("shows at most `max` toasts", async () => {
    render(
      <ToastStoreProvider store={store}>
        <Toaster closeLabel="Fermer" max={2} />
      </ToastStoreProvider>,
    );
    await act(async () => {
      store.add({ title: "1" });
      store.add({ title: "2" });
      store.add({ title: "3" });
    });
    const items = toasts();
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("2");
    expect(items[1]).toHaveTextContent("3");
  });
});
