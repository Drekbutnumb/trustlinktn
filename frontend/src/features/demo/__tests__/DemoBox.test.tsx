import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, type DevMessage, type DevPersona } from "@/lib/api";
import { ME, tokenOut } from "@/lib/api/__tests__/helpers";

import ar from "../../../../messages/ar.json";
import fr from "../../../../messages/fr.json";
import { personasResource } from "../api";
import { DemoBox, type DemoBoxProps } from "../components/DemoBox";
import { INBOX_POLL_MS, PROBE_RETRY_MS, STORAGE_KEY } from "../data";

// The feature's calls (`../api`): the HTTP side of `@/lib/api/dev.ts` is covered by
// dev-api.test.ts; here the box's behaviour on each answer.
const api = vi.hoisted(() => ({
  devPersonas: vi.fn<() => Promise<DevPersona[] | null>>(),
  readInbox: vi.fn<(options: { limit?: number; signal?: AbortSignal }) => Promise<DevMessage[]>>(),
  loginAs: vi.fn<(key: string) => Promise<unknown>>(),
}));
vi.mock("../api", async () => {
  const { createResource } = await import("@/lib/api");
  return {
    personasResource: createResource(() => api.devPersonas()),
    readInbox: api.readInbox,
    loginAs: api.loginAs,
  };
});

// The i18n router pushes through Next's; outside the app router we watch the calls.
const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => router,
  usePathname: () => "/sign-up",
  useParams: () => ({ locale: "fr" }),
}));

const persona = (key: string, label: string, canSignIn = true): DevPersona => ({
  key,
  label,
  kind: canSignIn ? "buyer" : "number",
  role: canSignIn ? "user" : "",
  phone: "+21622510101",
  can_sign_in: canSignIn,
  account: null,
});

const PERSONAS: DevPersona[] = [
  persona("moderator", "Moderator 1"),
  persona("chic_owner", "Chic store (honest, Instagram)"),
  persona("buyer_amira", "Amira (buyer)"),
  persona("bestdeals_chat", "BestDeals chat number", false),
];

const PHONE = "+21622123456";

const sms = (text: string, at = "2026-09-30T10:00:00Z", to = PHONE): DevMessage => ({
  at,
  channel: "sms",
  to,
  persona: null,
  text,
});

const apiError = (status: number, code: string) =>
  new ApiError({ status, code, message: `msg ${code}` });

/** The backend with its demo tools on: the personas answer, the inbox holds `inbox`. */
function serve(inbox: DevMessage[] = []) {
  api.devPersonas.mockResolvedValue(PERSONAS);
  api.readInbox.mockImplementation(async () => inbox);
}

function renderBox(props: Partial<DemoBoxProps> = {}, locale: "fr" | "ar" = "fr") {
  const wrap = (ui: ReactNode) => (
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "ar" ? (ar as unknown as typeof fr) : fr}
      timeZone="Africa/Tunis"
    >
      <div dir={locale === "ar" ? "rtl" : "ltr"}>{ui}</div>
    </NextIntlClientProvider>
  );
  const view = render(wrap(<DemoBox phone={null} {...props} />));
  return {
    ...view,
    rerenderBox: (next: Partial<DemoBoxProps>) =>
      view.rerender(wrap(<DemoBox phone={null} {...props} {...next} />)),
  };
}

beforeEach(() => {
  personasResource.reset();
  window.localStorage.clear();
  // most tests read the open card: a viewer who opened it once (a first visit starts folded)
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ open: true, corner: "bs" }));
  api.devPersonas.mockReset();
  api.readInbox.mockReset();
  api.loginAs.mockReset();
  Object.values(router).forEach((fn) => fn.mockClear());
  window.history.replaceState(null, "", "/sign-up");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("DemoBox: only with the backend's demo tools", () => {
  it("renders nothing when GET /dev/personas answers 404 (APP_ENV / DEMO_TOOLS off)", async () => {
    api.devPersonas.mockResolvedValue(null);
    const { container } = renderBox();
    await act(() => personasResource.ensure());
    expect(container.firstElementChild).toBeEmptyDOMElement();
    expect(api.devPersonas).toHaveBeenCalledTimes(1);
  });

  it("renders nothing while the backend cannot be reached", async () => {
    vi.useFakeTimers();
    api.devPersonas.mockRejectedValue(apiError(0, "network_error"));
    const { container } = renderBox();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(container.firstElementChild).toBeEmptyDOMElement();

    // The backend was still starting: the probe is tried again and the box appears.
    api.devPersonas.mockResolvedValue(PERSONAS);
    await act(() => vi.advanceTimersByTimeAsync(PROBE_RETRY_MS));
    expect(screen.getByRole("complementary", { name: "Outils de démo" })).toBeInTheDocument();
    expect(api.devPersonas).toHaveBeenCalledTimes(2);
  });

  it("shows the drawing's card: handle, DÉMO, 'en local seulement', fold button", async () => {
    serve();
    renderBox();
    const card = await screen.findByRole("complementary", { name: "Outils de démo" });

    expect(card).toHaveAttribute("data-corner", "bs");
    expect(within(card).getByText("DÉMO")).toBeInTheDocument();
    expect(within(card).getByText("en local seulement")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: /Déplacer la démo/ })).toBeInTheDocument();
    const fold = within(card).getByRole("button", { name: "Replier la démo" });
    expect(fold).toHaveAttribute("aria-expanded", "true");
    // No "Tester les erreurs" switches: real errors come from the real API.
    expect(within(card).queryByText(/Tester les erreurs/)).toBeNull();
  });
});

describe("DemoBox: fold", () => {
  it("folds into the small DÉMO pill and remembers it", async () => {
    serve();
    renderBox({ onReset: vi.fn() });
    const card = await screen.findByRole("complementary", { name: "Outils de démo" });

    fireEvent.click(within(card).getByRole("button", { name: "Replier la démo" }));

    expect(card).not.toHaveAttribute("data-open");
    expect(within(card).getByText("DÉMO")).toBeInTheDocument();
    expect(within(card).queryByText("en local seulement")).toBeNull();
    expect(within(card).queryByRole("button", { name: "Recommencer depuis le début" })).toBeNull();
    const open = within(card).getByRole("button", { name: "Ouvrir la démo" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).toMatchObject({ open: false });

    fireEvent.click(open);
    expect(within(card).getByRole("button", { name: "Recommencer depuis le début" })).toBeVisible();
  });

  it("a first visit starts folded: the open card would cover the form", async () => {
    window.localStorage.clear();
    serve();
    renderBox();
    const card = await screen.findByRole("complementary", { name: "Outils de démo" });
    expect(card).not.toHaveAttribute("data-open");
    expect(within(card).getByRole("button", { name: "Ouvrir la démo" })).toBeInTheDocument();
  });

  it("the code step opens it for the SMS, without changing the viewer's choice", async () => {
    window.localStorage.clear();
    serve([sms("TrustLinkTN: 482913")]);
    const view = renderBox({ phone: PHONE });
    const card = await screen.findByRole("complementary", { name: "Outils de démo" });
    expect(card).not.toHaveAttribute("data-open");
    view.rerenderBox({ onFillCode: vi.fn() });
    expect(card).toHaveAttribute("data-open");
    expect(await screen.findByText("482913")).toBeInTheDocument();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("starts folded and in its corner when the viewer left it so", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ open: false, corner: "te" }));
    serve();
    renderBox();
    const card = await screen.findByRole("complementary", { name: "Outils de démo" });
    expect(card).toHaveAttribute("data-corner", "te");
    expect(within(card).getByRole("button", { name: "Ouvrir la démo" })).toBeInTheDocument();
  });
});

describe("DemoBox: last SMS", () => {
  it("shows the number's last code from the inbox and fills it on the code step", async () => {
    const onFillCode = vi.fn();
    serve([
      sms("TrustLinkTN: 111111", "2026-09-30T10:01:00Z", "+21629510107"),
      sms("TrustLinkTN: 482913"),
    ]);
    renderBox({ phone: PHONE, onFillCode });

    const code = await screen.findByText("482913");
    expect(code.closest("[data-slot=mono]")).toHaveTextContent("TrustLinkTN: 482913");
    expect(screen.getByText("+216 22 123 456")).toBeInTheDocument();
    expect(screen.getByText(/Dernier SMS/)).toBeInTheDocument();
    expect(screen.queryByText("111111")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Remplir le code" }));
    expect(onFillCode).toHaveBeenCalledWith("482913");
  });

  it("offers no 'Remplir le code' outside the code step and reads nothing without a full number", async () => {
    serve([sms("TrustLinkTN: 482913")]);
    const { rerenderBox } = renderBox({ phone: "+216221" });
    await screen.findByRole("complementary", { name: "Outils de démo" });
    expect(api.readInbox).not.toHaveBeenCalled();

    rerenderBox({ phone: PHONE });
    expect(await screen.findByText("482913")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remplir le code" })).toBeNull();
  });

  it("reads the inbox again every 2 s while open, and stops once folded", async () => {
    vi.useFakeTimers();
    let inbox: DevMessage[] = [];
    serve();
    api.readInbox.mockImplementation(async () => inbox);
    renderBox({ phone: PHONE });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(api.readInbox).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Dernier SMS/)).toBeNull();

    inbox = [sms("TrustLinkTN: 204518")];
    await act(() => vi.advanceTimersByTimeAsync(INBOX_POLL_MS));
    expect(api.readInbox).toHaveBeenCalledTimes(2);
    expect(screen.getByText("204518")).toBeInTheDocument();

    inbox = [sms("TrustLinkTN: 777001", "2026-09-30T10:09:00Z"), ...inbox];
    await act(() => vi.advanceTimersByTimeAsync(INBOX_POLL_MS));
    expect(screen.getByText("777001")).toBeInTheDocument();
    expect(screen.queryByText("204518")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Replier la démo" }));
    await act(() => vi.advanceTimersByTimeAsync(INBOX_POLL_MS * 3));
    expect(api.readInbox).toHaveBeenCalledTimes(3);
  });
});

/** The persona list is folded by default: open it, return its group. */
async function openPersonas() {
  fireEvent.click(await screen.findByRole("button", { name: /Se connecter en tant que/ }));
  return screen.getByRole("group", { name: /Se connecter en tant que/ });
}

describe("DemoBox: reset and personas", () => {
  it("'Recommencer depuis le début' calls the page back", async () => {
    const onReset = vi.fn();
    serve();
    renderBox({ onReset });
    fireEvent.click(await screen.findByRole("button", { name: "Recommencer depuis le début" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("lists only the personas that can sign in, named from their label", async () => {
    serve();
    renderBox();
    const group = await openPersonas();
    const chips = within(group).getAllByRole("button");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Moderator 1", "Chic store", "Amira"]);
    expect(chips[1]).toHaveAttribute("title", "Chic store (honest, Instagram)");
  });

  it("signs in as the persona through the real API, then goes home", async () => {
    serve();
    let finish: (value: unknown) => void = () => {};
    api.loginAs.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    renderBox();
    const group = await openPersonas();
    fireEvent.click(within(group).getByRole("button", { name: "Amira" }));

    // While the call runs: the chip is busy and the others wait.
    expect(api.loginAs).toHaveBeenCalledWith("buyer_amira");
    expect(within(group).getByRole("button", { name: "Amira" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(within(group).getByRole("button", { name: "Moderator 1" })).toBeDisabled();
    expect(router.push).not.toHaveBeenCalled();

    await act(async () => finish({ tokens: tokenOut("tok-amira"), me: ME }));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push.mock.calls[0]![0]).toBe("/");
  });

  it("goes to the ?next= path when the page has one (and only a path of this app)", async () => {
    window.history.replaceState(null, "", "/sign-up?next=%2Fhome");
    serve();
    api.loginAs.mockResolvedValue({ tokens: tokenOut("tok"), me: ME });
    renderBox();
    const group = await openPersonas();
    await act(async () => {
      fireEvent.click(within(group).getByRole("button", { name: "Moderator 1" }));
    });
    expect(router.push.mock.calls[0]![0]).toBe("/home");

    window.history.replaceState(null, "", "/sign-up?next=%2F%2Fevil.example");
    await act(async () => {
      fireEvent.click(within(group).getByRole("button", { name: "Moderator 1" }));
    });
    expect(router.push.mock.calls[1]![0]).toBe("/");
  });

  it("says why when the API refuses, and names an unknown code", async () => {
    serve();
    api.loginAs.mockRejectedValueOnce(apiError(422, "no_account"));
    renderBox();
    const group = await openPersonas();
    await act(async () => {
      fireEvent.click(within(group).getByRole("button", { name: "Amira" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Ce numéro de démo n'a pas de compte.");
    expect(router.push).not.toHaveBeenCalled();

    api.loginAs.mockRejectedValueOnce(apiError(418, "teapot"));
    await act(async () => {
      fireEvent.click(within(group).getByRole("button", { name: "Amira" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Connexion impossible (teapot).");
  });
});

describe("DemoBox: drag and corners", () => {
  function press(target: Element, x: number, y: number) {
    fireEvent.pointerDown(target, { button: 0, clientX: x, clientY: y, pointerId: 1 });
  }

  it("follows the pointer anywhere, then snaps to the nearest corner", async () => {
    serve();
    renderBox();
    const card = await screen.findByRole("complementary", { name: "Outils de démo" });
    const handle = card.querySelector("[data-slot=demo-handle]")!;
    const { innerWidth: w, innerHeight: h } = window;

    press(handle, 30, h - 30);
    fireEvent.pointerMove(window, { clientX: w - 40, clientY: 60 });
    expect(card).toHaveAttribute("data-dragging");
    expect(card).not.toHaveAttribute("data-corner");
    expect(card.style.left).not.toBe("");
    fireEvent.pointerUp(window, { clientX: w - 40, clientY: 60 });

    expect(card).not.toHaveAttribute("data-dragging");
    expect(card).toHaveAttribute("data-corner", "te");
    expect(card.style.left).toBe("");
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).toMatchObject({ corner: "te" });
  });

  it("a press that does not travel is not a drag; the fold button never drags", async () => {
    serve();
    renderBox();
    const card = await screen.findByRole("complementary", { name: "Outils de démo" });
    const handle = card.querySelector("[data-slot=demo-handle]")!;

    press(handle, 30, 700);
    fireEvent.pointerMove(window, { clientX: 32, clientY: 701 });
    fireEvent.pointerUp(window, { clientX: 32, clientY: 701 });
    expect(card).toHaveAttribute("data-corner", "bs");

    press(within(card).getByRole("button", { name: "Replier la démo" }), 30, 700);
    fireEvent.pointerMove(window, { clientX: 900, clientY: 20 });
    expect(card).not.toHaveAttribute("data-dragging");
    fireEvent.pointerUp(window, { clientX: 900, clientY: 20 });
    expect(card).toHaveAttribute("data-corner", "bs");
  });

  it("moves between corners with the arrow keys on the grip, mirrored in Arabic", async () => {
    serve();
    renderBox();
    const card = await screen.findByRole("complementary", { name: "Outils de démo" });
    const grip = within(card).getByRole("button", { name: /Déplacer la démo/ });

    fireEvent.keyDown(grip, { key: "ArrowUp" });
    expect(card).toHaveAttribute("data-corner", "ts");
    fireEvent.keyDown(grip, { key: "ArrowRight" });
    expect(card).toHaveAttribute("data-corner", "te");
    cleanup();

    window.localStorage.clear();
    renderBox({}, "ar");
    const arCard = await screen.findByRole("complementary", { name: "أدوات العرض التجريبي" });
    fireEvent.keyDown(within(arCard).getByRole("button", { name: /نقل العرض التجريبي/ }), {
      key: "ArrowLeft",
    });
    // Bottom start is bottom-right in Arabic: left is the inline end.
    expect(arCard).toHaveAttribute("data-corner", "be");
  });

  it("drops its window listeners when unmounted mid-drag", async () => {
    serve();
    const { unmount } = renderBox();
    const card = await screen.findByRole("complementary", { name: "Outils de démo" });
    const remove = vi.spyOn(window, "removeEventListener");
    press(card.querySelector("[data-slot=demo-handle]")!, 30, 700);
    unmount();
    expect(remove.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(["pointermove", "pointerup", "pointercancel"]),
    );
    remove.mockRestore();
  });
});
