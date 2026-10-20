// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider } from "@/components/theme";
import { ApiError, type Me } from "@/lib/api";
import { authStore } from "@/lib/auth/session";
import { ROUTES } from "@/lib/routes";

import ar from "../../../../messages/ar.json";
import fr from "../../../../messages/fr.json";
import { LAST_METHOD_KEY } from "../components/card/logic";
import { REDIRECT_MS } from "../components/card/SuccessView";
import { SigninPage } from "../components/SigninPage";
import type { DemoTarget } from "../components/sms/types";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/sign-in",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => router,
  };
});

const api = vi.hoisted(() => ({
  loginWithPassword: vi.fn(),
  getMe: vi.fn(),
  verifyStaffCode: vi.fn(),
}));
vi.mock("@/lib/api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/auth")>()),
  ...api,
}));

const fillCode = vi.hoisted(() => vi.fn());
vi.mock("../components/sms/SmsTab", () => ({
  SmsTab: ({
    onSignedIn,
    onDemoTarget,
  }: {
    onSignedIn: () => void;
    onDemoTarget: (target: DemoTarget) => void;
  }) => (
    <div data-testid="sms-tab">
      <button type="button" onClick={() => onDemoTarget({ phone: "+21622510101", fillCode })}>
        sms target
      </button>
      <button type="button" onClick={onSignedIn}>
        sms signed in
      </button>
    </div>
  ),
}));
vi.mock("../components/forgot/ForgotFlow", () => ({
  ForgotFlow: ({ onSignedIn, onBack }: { onSignedIn: () => void; onBack: () => void }) => (
    <div data-testid="forgot-flow">
      <button type="button" onClick={onBack}>
        forgot back
      </button>
      <button type="button" onClick={onSignedIn}>
        forgot signed in
      </button>
    </div>
  ),
}));

const demo = vi.hoisted(() => ({
  props: null as null | {
    phone: string | null;
    onFillCode?: (code: string) => void;
    onReset?: () => void;
  },
}));
vi.mock("@/features/demo", () => ({
  DemoBox: (props: NonNullable<typeof demo.props>) => {
    demo.props = props;
    return <div data-testid="demo-box" data-phone={props.phone ?? ""} />;
  },
}));

const ME = {
  id: "u1",
  phone: "+216 22 *** *01",
  role: "user",
  status: "active",
  display_name: "Amira",
  nickname: "amira",
  full_name: null,
  email: null,
  email_verified: false,
  account_type: "buyer",
  has_password: true,
  language: "fr",
  verified_store: false,
  represented_carriers: [],
  unread_notifications: 2,
  preferences: {},
} as unknown as Me;

function renderPage(locale: "fr" | "ar" = "fr") {
  const messages = locale === "fr" ? fr : (ar as typeof fr);
  return render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Africa/Tunis">
      <ThemeProvider>
        <div dir={locale === "ar" ? "rtl" : "ltr"}>
          <SigninPage />
        </div>
      </ThemeProvider>
    </NextIntlClientProvider>,
  );
}

const identifier = () => screen.getByLabelText<HTMLInputElement>("Téléphone ou e-mail");
const password = () =>
  screen.getByLabelText<HTMLInputElement>("Mot de passe", { selector: "input" });
const submit = () => screen.getByRole("button", { name: /Se connecter|Réessayer dans/ });
const card = () => document.querySelector<HTMLElement>('[data-slot="signin-card"]')!;

function fillValid(ident = "22 510 101", pw = "TrustDemo#2026") {
  fireEvent.change(identifier(), { target: { value: ident } });
  fireEvent.change(password(), { target: { value: pw } });
}

function signInWorks() {
  api.loginWithPassword.mockResolvedValue({ access_token: "t" });
  api.getMe.mockImplementation(async () => {
    authStore.setUser(ME);
    return ME;
  });
}

beforeEach(() => {
  window.history.replaceState(null, "", "/sign-in");
});

afterEach(() => {
  vi.useRealTimers();
  for (const mock of Object.values(api)) mock.mockReset();
  router.push.mockReset();
  router.replace.mockReset();
  fillCode.mockReset();
  demo.props = null;
  window.localStorage.clear();
  authStore.markSignedOut({ broadcast: false });
  document.documentElement.removeAttribute("data-theme");
});

describe("frame", () => {
  it("draws the logo home link, Retour, the language pill, the theme button, the links under the card", () => {
    renderPage();
    expect(screen.getByRole("link", { name: "TrustLinkTN — accueil" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "Retour" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("navigation", { name: "Langue" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Changer de mode clair / sombre" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Pas encore de compte ?")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Créer un compte/ })).toHaveAttribute(
      "href",
      ROUTES.signUp,
    );
    expect(
      screen.getByText("Mot de passe stocké haché · session de 30 jours sur cet appareil"),
    ).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("goes back to the ?next= app path and carries it to the sign-up page", () => {
    window.history.replaceState(null, "", "/sign-in?next=%2Forders");
    renderPage();
    expect(screen.getByRole("link", { name: "Retour" })).toHaveAttribute("href", "/orders");
    expect(screen.getByRole("link", { name: /Créer un compte/ })).toHaveAttribute(
      "href",
      "/sign-up?next=%2Forders",
    );
  });

  it("ignores a ?next= that leaves the app", () => {
    window.history.replaceState(null, "", "/sign-in?next=https%3A%2F%2Fevil.test");
    renderPage();
    expect(screen.getByRole("link", { name: "Retour" })).toHaveAttribute("href", "/");
  });

  it("renders the same markup in light mode (colours are tokens)", () => {
    document.documentElement.dataset.theme = "light";
    renderPage();
    expect(screen.getByRole("heading", { name: "Bon retour." })).toBeInTheDocument();
    expect(card()).toBeInTheDocument();
  });
});

describe("tabs", () => {
  it("opens on the password tab with a real tab list", () => {
    renderPage();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Mot de passe", "Code SMS"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[0]).toHaveAttribute("tabindex", "0");
    expect(tabs[1]).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", tabs[0].id);
    expect(screen.queryByText("Dernière méthode utilisée sur cet appareil")).toBeNull();
  });

  it("switches with a click and with the arrow keys", () => {
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "Code SMS" }));
    expect(screen.getByTestId("sms-tab")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="tab-pill"]')).toHaveAttribute("data-tab", "sms");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Code SMS" }), { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "Mot de passe" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Mot de passe" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Mot de passe" }), { key: "End" });
    expect(screen.getByTestId("sms-tab")).toBeInTheDocument();
  });

  it("opens the SMS tab first when it was the last method on this device", () => {
    window.localStorage.setItem(LAST_METHOD_KEY, "sms");
    renderPage();
    expect(screen.getByRole("tab", { name: /Code SMS/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Dernière méthode utilisée sur cet appareil")).toBeInTheDocument();
    const smsTab = screen.getByRole("tab", { name: /Code SMS/ });
    expect(within(smsTab).getByTitle("Dernière méthode utilisée")).toBeInTheDocument();
  });

  it("hands the SMS tab's number and code filler to the demo box, and resets on Recommencer", () => {
    renderPage();
    expect(screen.getByTestId("demo-box")).toHaveAttribute("data-phone", "");
    fireEvent.click(screen.getByRole("tab", { name: "Code SMS" }));
    fireEvent.click(screen.getByRole("button", { name: "sms target" }));
    expect(screen.getByTestId("demo-box")).toHaveAttribute("data-phone", "+21622510101");
    demo.props?.onFillCode?.("482913");
    expect(fillCode).toHaveBeenCalledWith("482913");
    act(() => demo.props?.onReset?.());
    expect(screen.getByRole("tab", { name: "Mot de passe" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByTestId("demo-box")).toHaveAttribute("data-phone", "");
  });
});

describe("password tab", () => {
  it("detects a phone number: +216 box, mono digits, the 'téléphone' chip", () => {
    renderPage();
    fireEvent.change(identifier(), { target: { value: "22 510 101" } });
    expect(document.querySelector('[data-slot="ident-kind"]')).toHaveAttribute(
      "data-kind",
      "phone",
    );
    expect(screen.getByText("téléphone")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="country-box"]')).toHaveTextContent("+216");
    expect(identifier().className).toContain("font-mono");
  });

  it("detects an e-mail: the 'e-mail' chip, no +216 box", () => {
    renderPage();
    fireEvent.change(identifier(), { target: { value: "amira@demo.trustlink.test" } });
    expect(screen.getByText("e-mail")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="country-box"]')).toBeNull();
    expect(identifier().className).toContain("font-sans");
  });

  it("toggles the password visibility", () => {
    renderPage();
    expect(password()).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Afficher le mot de passe" }));
    expect(password()).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Masquer le mot de passe" }));
    expect(password()).toHaveAttribute("type", "password");
  });

  it("warns when Caps Lock is on, until the field loses focus", () => {
    renderPage();
    fireEvent.keyDown(password(), { key: "A", modifierCapsLock: true });
    expect(screen.getByText("Majuscules activées")).toBeInTheDocument();
    fireEvent.blur(password());
    expect(screen.queryByText("Majuscules activées")).toBeNull();
  });

  it("keeps the button inert until both fields are complete", () => {
    renderPage();
    expect(submit()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(submit());
    expect(api.loginWithPassword).not.toHaveBeenCalled();
    fillValid("22 510 101", "short");
    expect(submit()).toHaveAttribute("aria-disabled", "true");
    fireEvent.change(password(), { target: { value: "TrustDemo#2026" } });
    expect(submit()).not.toHaveAttribute("aria-disabled");
  });

  it("asks a staff account for the SMS code after the right password", async () => {
    api.loginWithPassword.mockRejectedValue(
      new ApiError({
        status: 401,
        code: "staff_code_required",
        message: "code",
        details: { staff_token: "staff-token-1234567", expires_in: 300 },
      }),
    );
    api.verifyStaffCode.mockRejectedValueOnce(
      new ApiError({ status: 401, code: "otp_invalid", message: "wrong" }),
    );
    renderPage();
    fillValid("20 400 100");
    fireEvent.click(submit());
    const step = await screen.findByText("Un code en plus");
    expect(step).toBeInTheDocument();
    expect(api.getMe).not.toHaveBeenCalled();
    const code = screen.getByLabelText<HTMLInputElement>("Code reçu par SMS");
    fireEvent.change(code, { target: { value: "000000" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Code incorrect.");
    signInWorks();
    api.verifyStaffCode.mockResolvedValue({ access_token: "t" });
    fireEvent.change(code, { target: { value: "123456" } });
    await act(async () => {});
    expect(api.verifyStaffCode).toHaveBeenLastCalledWith("staff-token-1234567", "123456");
    expect(api.getMe).toHaveBeenCalled();
  });

  it("shows a neutral error on invalid_credentials: which part is wrong is never said", async () => {
    api.loginWithPassword.mockRejectedValue(
      new ApiError({ status: 401, code: "invalid_credentials", message: "wrong" }),
    );
    renderPage();
    fillValid();
    fireEvent.click(submit());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Identifiant ou mot de passe incorrect.");
    expect(alert).toHaveTextContent("Pour votre sécurité, on ne précise pas lequel des deux.");
    expect(alert).toHaveAttribute("data-card-error");
    expect(api.loginWithPassword).toHaveBeenCalledWith("+21622510101", "TrustDemo#2026");
    expect(api.getMe).not.toHaveBeenCalled();
    expect(password()).toHaveValue("");
    expect(password()).toHaveFocus();
    expect(identifier()).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(password(), { target: { value: "x" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("counts down on rate_limited, then lets the visitor try again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.loginWithPassword.mockRejectedValue(
      new ApiError({ status: 429, code: "rate_limited", message: "wait", retryAfterSeconds: 65 }),
    );
    renderPage();
    fillValid();
    fireEvent.click(submit());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Trop d'essais pour le moment.");
    expect(alert).toHaveTextContent(
      "Attendez la fin du compte à rebours, ou connectez-vous par code SMS.",
    );
    expect(within(alert).getByRole("button", { name: "connectez-vous par code SMS" })).toBeTruthy();
    expect(submit()).toHaveTextContent("Réessayer dans 1:05");
    expect(submit()).toHaveAttribute("aria-disabled", "true");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(submit()).toHaveTextContent(/Réessayer dans 1:0[0-1]/);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    expect(submit()).toHaveTextContent("Se connecter");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(submit()).not.toHaveAttribute("aria-disabled");
  });

  it("opens the SMS tab from the lock message", async () => {
    api.loginWithPassword.mockRejectedValue(
      new ApiError({ status: 429, code: "rate_limited", message: "wait", retryAfterSeconds: 300 }),
    );
    renderPage();
    fillValid();
    fireEvent.click(submit());
    const alert = await screen.findByRole("alert");
    fireEvent.click(within(alert).getByRole("button", { name: "connectez-vous par code SMS" }));
    expect(screen.getByRole("tab", { name: /Code SMS/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("sms-tab")).toBeInTheDocument();
  });

  it("shows the shared text of any other error code", async () => {
    api.loginWithPassword.mockRejectedValue(
      new ApiError({ status: 403, code: "account_inactive", message: "inactive" }),
    );
    renderPage();
    fillValid("amira@demo.trustlink.test");
    fireEvent.click(submit());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveAttribute("data-code", "account_inactive");
    expect(alert.textContent).not.toMatch(/signin\.errors/);
    expect(api.loginWithPassword).toHaveBeenCalledWith(
      "amira@demo.trustlink.test",
      "TrustDemo#2026",
    );
  });
});

describe("success", () => {
  it("welcomes the visitor by nickname, remembers the method, then goes home", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signInWorks();
    renderPage();
    fillValid();
    fireEvent.click(submit());
    const done = await screen.findByRole("status");
    expect(api.getMe).toHaveBeenCalled();
    expect(within(done).getByRole("heading")).toHaveTextContent("Bon retour, @amira.");
    expect(within(done).getByText("2 notifications non lues")).toBeInTheDocument();
    expect(within(done).getByText("connecté par mot de passe")).toBeInTheDocument();
    expect(within(done).getByText("Retour à l'accueil…")).toBeInTheDocument();
    expect(card()).toHaveAttribute("data-done", "true");
    expect(window.localStorage.getItem(LAST_METHOD_KEY)).toBe("password");
    expect(screen.queryByText("Pas encore de compte ?")).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REDIRECT_MS);
    });
    expect(router.push).toHaveBeenCalledWith("/");
  });

  it("goes back to the ?next= path", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.history.replaceState(null, "", "/sign-in?next=%2Forders");
    signInWorks();
    renderPage();
    fillValid();
    fireEvent.click(submit());
    await screen.findByText("Retour à la page d'où vous veniez…");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REDIRECT_MS);
    });
    expect(router.push).toHaveBeenCalledWith("/orders");
  });

  it("says the account is back when the sign-in cancelled its deletion, and waits longer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signInWorks();
    api.loginWithPassword.mockResolvedValue({ access_token: "t", deletion_cancelled: true });
    renderPage();
    fillValid();
    fireEvent.click(submit());
    const done = await screen.findByRole("status");
    expect(
      within(done).getByText("Votre compte est revenu : sa suppression est annulée."),
    ).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REDIRECT_MS);
    });
    expect(router.push).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REDIRECT_MS);
    });
    expect(router.push).toHaveBeenCalledWith("/");
  });

  it("has no unread chip at zero and no name without a nickname", async () => {
    api.loginWithPassword.mockResolvedValue({ access_token: "t" });
    api.getMe.mockImplementation(async () => {
      const me = { ...ME, nickname: null, unread_notifications: 0 } as Me;
      authStore.setUser(me);
      return me;
    });
    renderPage();
    fillValid();
    fireEvent.click(submit());
    const done = await screen.findByRole("status");
    expect(within(done).getByRole("heading")).toHaveTextContent("Bon retour.");
    expect(done.querySelector('[data-slot="unread"]')).toBeNull();
  });

  it("counts an SMS sign-in as the SMS method", async () => {
    signInWorks();
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "Code SMS" }));
    fireEvent.click(screen.getByRole("button", { name: "sms signed in" }));
    const done = await screen.findByRole("status");
    expect(within(done).getByText("connecté par code SMS")).toBeInTheDocument();
    expect(window.localStorage.getItem(LAST_METHOD_KEY)).toBe("sms");
  });

  it("opens the reset flow in the card, comes back, and counts a reset as a password", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Mot de passe oublié ?" }));
    expect(screen.getByTestId("forgot-flow")).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByText("Pas encore de compte ?")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "forgot back" }));
    expect(screen.getByRole("tablist")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mot de passe oublié ?" }));
    fireEvent.click(screen.getByRole("button", { name: "forgot signed in" }));
    const done = await screen.findByRole("status");
    expect(within(done).getByText("connecté par nouveau mot de passe")).toBeInTheDocument();
    expect(window.localStorage.getItem(LAST_METHOD_KEY)).toBe("password");
  });
});

describe("already signed in", () => {
  it("goes straight on to ?next= when the page opens signed in", () => {
    window.history.replaceState(null, "", "/sign-in?next=%2Fme");
    authStore.setSession({ accessToken: "t", user: ME });
    renderPage();
    expect(router.replace).toHaveBeenCalledWith("/me");
  });

  it("goes home without ?next=", () => {
    authStore.setSession({ accessToken: "t", user: ME });
    renderPage();
    expect(router.replace).toHaveBeenCalledWith(ROUTES.landing);
  });

  it("stays for a signed-out visitor, and after a sign-in made on the page", async () => {
    signInWorks();
    renderPage();
    fillValid();
    fireEvent.click(submit());
    await screen.findByRole("heading", { name: /Bon retour/ });
    authStore.setSession({ accessToken: "t", user: ME });
    await act(async () => {});
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("card surface", () => {
  it("follows the cursor with the spotlight, never for touch", () => {
    renderPage();
    fireEvent.pointerMove(card(), { clientX: 40, clientY: 30, pointerType: "touch" });
    expect(card()).not.toHaveAttribute("data-spot");
    fireEvent.pointerMove(card(), { clientX: 40, clientY: 30, pointerType: "mouse" });
    expect(card()).toHaveAttribute("data-spot", "on");
    expect(card().style.getPropertyValue("--spot-x")).toBe("40px");
    fireEvent.pointerLeave(card());
    expect(card()).not.toHaveAttribute("data-spot");
  });

  it("reads right to left in Arabic, with the translated texts", () => {
    renderPage("ar");
    expect(screen.getByRole("heading", { name: "مرحبًا بعودتك." })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "كلمة المرور",
      "رمز SMS",
    ]);
  });
});
