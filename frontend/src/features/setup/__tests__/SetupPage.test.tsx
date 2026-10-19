import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

import ar from "../../../../messages/ar.json";
import fr from "../../../../messages/fr.json";
import type {
  StoreDelivery,
  StoreDetails,
  StoreReference,
  StoreSetup,
  StoreVerification,
} from "../api";
import { SetupPage } from "../components/SetupPage";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/setup",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  };
});

// The page's calls, answered by each test.
const api = vi.hoisted(() => ({
  getMyStore: vi.fn(),
  getStoreReference: vi.fn(),
  getStoreDetails: vi.fn(),
  getStoreDelivery: vi.fn(),
  saveStoreDetails: vi.fn(),
  saveStoreDelivery: vi.fn(),
  skipFirstProduct: vi.fn(),
  openMyStore: vi.fn(),
  uploadStorePicture: vi.fn(),
  getMyStoreQr: vi.fn(() => Promise.reject(new Error("no qr in tests"))),
}));
vi.mock("../api", () => api);

// The two parts built on their own are stand-ins here (their own tests cover them).
vi.mock("../components/window", () => ({
  VerificationWindow: ({
    open,
    refresh,
    onDone,
  }: {
    open: boolean;
    refresh: () => Promise<unknown>;
    onDone: () => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="window">
        <button type="button" onClick={() => void refresh()}>
          stub-check
        </button>
        <button type="button" onClick={onDone}>
          stub-done
        </button>
      </div>
    ) : null,
}));
vi.mock("../components/steps", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../components/steps")>()),
  SetupCard: ({ openStep }: { openStep: string | null }) => (
    <div data-testid="setup-card" data-open-step={openStep ?? ""} />
  ),
}));

// The frame is not mounted: the page's title row only.
vi.mock("@/features/shell", () => ({
  AppPage: ({
    title,
    titleExtra,
    children,
  }: {
    title: string;
    titleExtra?: ReactNode;
    children?: ReactNode;
  }) => (
    <main>
      <h1>{title}</h1>
      {titleExtra}
      {children}
    </main>
  ),
}));

const frame = vi.hoisted(() => ({ reloadMe: vi.fn(), reloadCounters: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  useMe: () => ({ me: { verified_store: false }, reload: frame.reloadMe }),
  useCounters: () => ({ counters: null, reload: frame.reloadCounters }),
}));

const labels = (fr: string) => ({ fr, ar: fr, en: fr });

const REFERENCE: StoreReference = {
  store_types: [{ code: "make", name: labels("Je fabrique"), hint: null }],
  categories: [],
  governorates: [{ code: "sfax", name: labels("Sfax"), region: "south", lat: 34.74, lng: 10.72 }],
  return_policies: [
    { code: "exchange_7d", title: labels("Échange à 7 jours"), text: labels("Échange.") },
  ],
  delivery_modes: [{ code: "carrier", name: labels("Un transporteur") }],
  fee_plans: [{ code: "flat", name: labels("7 DT partout") }],
  tints: ["sable", "olive"],
  layouts: ["vitrine"],
  limits: { native_open_orders_max: 5, native_finished_orders_to_unlock: 3 },
};

const DETAILS = {
  name: "Chic Store",
  tagline: "",
  description: "",
  store_type: null,
  categories: [],
  hashtags: [],
  has_shop: null,
  shop_address: "",
  shop_governorate: null,
  shop_hours: null,
  maps_url: "",
  logo: null,
  tint: "olive",
  return_policy: null,
  return_policy_text: "",
} as unknown as StoreDetails;

const DELIVERY = {
  ships_from: null,
  modes: [],
  fee_plan: null,
  flat_fee: null,
  south_fee: null,
  default_delay_days: null,
  zones: [],
} as unknown as StoreDelivery;

function verification(over: Partial<StoreVerification> = {}): StoreVerification {
  return {
    state: "pending",
    kind: "social",
    method: "bio_code",
    challenge_id: "c1",
    code: "TL-7F3K9M",
    expires_at: null,
    attempts: 0,
    ...over,
  };
}

const LOCKED = [
  "add_product",
  "receive_orders",
  "publish_as_store",
  "check_buyer",
  "report_buyer",
  "public_page",
  "claim_as_store",
];

function store(over: Partial<StoreSetup> = {}): StoreSetup {
  return {
    kind: "page",
    profile: {
      profile_id: "p1",
      platform: "instagram",
      handle: "chic.store",
      url: "https://instagram.com/chic.store",
      name: "Chic Store",
    },
    verification: verification(),
    locked_actions: LOCKED,
    available_actions: ["browse", "buy", "read", "contact_moderator"],
    steps: [
      { key: "identity", done: true, skipped: false },
      { key: "delivery", done: true, skipped: false },
      { key: "returns", done: false, skipped: false },
      { key: "first_product", done: false, skipped: false },
    ],
    ready_to_open: false,
    status: "in_preparation",
    ...over,
  };
}

const VERIFIED = { verification: verification({ state: "verified" }), locked_actions: [] };

function renderPage(locale: "fr" | "ar" = "fr") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "fr" ? fr : ar}>
      <SetupPage />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  api.getStoreReference.mockResolvedValue(REFERENCE);
  api.getStoreDetails.mockResolvedValue(DETAILS);
  api.getStoreDelivery.mockResolvedValue(DELIVERY);
  frame.reloadMe.mockResolvedValue(null);
  frame.reloadCounters.mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("before verification", () => {
  it("shows the hero with the real code, six locked tiles, and opens the window", async () => {
    api.getMyStore.mockResolvedValue(store());
    renderPage();

    expect(await screen.findByText("Prouvez que Chic Store est à vous.")).toBeInTheDocument();
    expect(screen.getByText("TL-7F3K9M, valable 48 h")).toBeInTheDocument();
    expect(screen.getByTestId("setup-state")).toHaveTextContent("à vérifier");
    const tiles = screen.getAllByTitle("Après la vérification");
    expect(tiles).toHaveLength(6);

    fireEvent.click(tiles[0]);
    expect(screen.getByRole("dialog", { name: "window" })).toBeInTheDocument();
  });

  it("keeps the window open on its seal once verified, then shows the set-up", async () => {
    api.getMyStore.mockResolvedValue(store());
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Vérifier ma boutique" }));

    api.getMyStore.mockResolvedValue(store(VERIFIED));
    fireEvent.click(screen.getByRole("button", { name: "stub-check" }));
    expect(await screen.findByText("DÉVERROUILLÉ")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "window" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "stub-done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(frame.reloadMe).toHaveBeenCalled();
  });

  it("asks a store born here to confirm its e-mail", async () => {
    api.getMyStore.mockResolvedValue(
      store({ kind: "here", verification: verification({ kind: "native", method: "email" }) }),
    );
    renderPage();
    expect(
      await screen.findByText("Confirmez votre e-mail : Chic Store sera vérifiée."),
    ).toBeInTheDocument();
    expect(screen.getByText("votre e-mail")).toBeInTheDocument();
  });

  it("tells a screenshot is with a moderator and offers the code again", async () => {
    api.getMyStore.mockResolvedValue(
      store({ verification: verification({ state: "review", method: "screenshot" }) }),
    );
    renderPage();
    expect(
      await screen.findByText("Un modérateur regarde votre capture d'écran."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer avec le code" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("tells a code read outside the bio is with a moderator, without a screenshot", async () => {
    api.getMyStore.mockResolvedValue(
      store({
        verification: verification({
          state: "review",
          method: "bio_code",
          last_check_result: "code_in_page_body",
        }),
      }),
    );
    renderPage();
    const hero = await screen.findByTestId("setup-hero");
    expect(within(hero).getByText("Un modérateur regarde votre page.")).toBeInTheDocument();
    expect(within(hero).getByText("Code lu sur la page")).toBeInTheDocument();
    expect(within(hero).queryByText(/capture/)).toBeNull();
  });

  it("says when the page is someone else's, and gives a moderator's reason as a quote", async () => {
    api.getMyStore.mockResolvedValue(
      store({ verification: verification({ last_check_result: "store_already_verified" }) }),
    );
    const first = renderPage();
    expect(
      await screen.findByText("Cette page est déjà vérifiée par quelqu'un d'autre."),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("setup-hero")).getByRole("link", {
        name: "Contacter un modérateur",
      }),
    ).toBeInTheDocument();
    first.unmount();

    api.getMyStore.mockResolvedValue(
      store({ verification: verification({ state: "refused", refused_reason: "Code absent" }) }),
    );
    renderPage();
    expect(
      await screen.findByText("Un modérateur n'a pas confirmé que cette page est à vous."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Sa raison : « Code absent »/)).toBeInTheDocument();
  });

  it("shows only the tiles the server still locks", async () => {
    api.getMyStore.mockResolvedValue(store({ locked_actions: ["add_product", "check_buyer"] }));
    renderPage();
    await screen.findByText("Prouvez que Chic Store est à vous.");
    expect(screen.getAllByTitle("Après la vérification")).toHaveLength(2);
  });
});

describe("getting ready", () => {
  it("unlocks the actions, mounts the steps and keeps opening off until the four are done", async () => {
    api.getMyStore.mockResolvedValue(store(VERIFIED));
    renderPage();

    expect(await screen.findByText("DÉVERROUILLÉ")).toBeInTheDocument();
    expect(screen.getByTestId("setup-card")).toHaveAttribute("data-open-step", "identity");
    const open = screen.getByTestId("open-store");
    expect(open).toHaveTextContent("Encore 2 étapes avant d'ouvrir");
    expect(open).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(open);
    expect(api.openMyStore).not.toHaveBeenCalled();
    expect(screen.getByTestId("shop-front")).toHaveAttribute("data-shutter", "56");
  });

  it("opens the store and shows the open screen", async () => {
    const ready = store({
      ...VERIFIED,
      ready_to_open: true,
      steps: store().steps.map((s) => ({ ...s, done: true })),
    });
    api.getMyStore.mockResolvedValue(ready);
    api.openMyStore.mockResolvedValue({
      ...ready,
      status: "open",
      opened_at: "2026-10-03T10:00:00Z",
      page_url: "https://trustlink.tn/stores/chic-store",
    });
    renderPage();

    const open = await screen.findByTestId("open-store");
    expect(open).toHaveTextContent("Lever le rideau : ouvrir la boutique");
    fireEvent.click(open);

    expect(await screen.findByText("Chic Store est ouverte.")).toBeInTheDocument();
    expect(screen.getByText("trustlink.tn/stores/chic-store")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir ma page" })).toHaveAttribute(
      "href",
      expect.stringContaining("/stores/chic-store"),
    );
    expect(screen.getByText("ET MAINTENANT : VOTRE PREMIÈRE COMMANDE")).toBeInTheDocument();
    expect(frame.reloadCounters).toHaveBeenCalled();
  });

  it("words a refused opening", async () => {
    const ready = store({ ...VERIFIED, ready_to_open: true });
    api.getMyStore.mockResolvedValue(ready);
    api.openMyStore.mockRejectedValue(
      new ApiError({ status: 409, code: "setup_incomplete", message: "x" }),
    );
    renderPage();
    fireEvent.click(await screen.findByTestId("open-store"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Il reste des étapes à faire avant d'ouvrir.",
    );
  });

  it("shows the order limit of a store born here", async () => {
    api.getMyStore.mockResolvedValue(store({ ...VERIFIED, kind: "here" }));
    renderPage();
    expect(
      await screen.findByText(
        "Pour commencer : 5 commandes en cours au plus, jusqu'à 3 commandes terminées.",
      ),
    ).toBeInTheDocument();
  });
});

describe("following the store", () => {
  it("reads the store again while its page is being read and the window is closed", async () => {
    api.getMyStore.mockResolvedValue(store({ verification: verification({ state: "checking" }) }));
    renderPage();
    await screen.findByText("Prouvez que Chic Store est à vous.");
    const before = api.getMyStore.mock.calls.length;
    await waitFor(() => expect(api.getMyStore.mock.calls.length).toBeGreaterThan(before), {
      timeout: 4500,
    });
  });

  it("refreshes the account's menu once the store is verified, however it happened", async () => {
    api.getMyStore.mockResolvedValue(store(VERIFIED)); // e.g. a moderator approved it
    renderPage();
    await screen.findByText("DÉVERROUILLÉ");
    // the menu is refreshed by an effect right after the page shows it (slower under load)
    await waitFor(() => expect(frame.reloadMe).toHaveBeenCalled());
    expect(frame.reloadCounters).toHaveBeenCalled();
  });
});

describe("other cases", () => {
  it("tells a buyer account it has no store, without reading details", async () => {
    api.getMyStore.mockResolvedValue(store({ kind: null, profile: null }));
    renderPage();
    expect(await screen.findByTestId("setup-no-store")).toBeInTheDocument();
    expect(api.getStoreDetails).not.toHaveBeenCalled();
  });

  it("offers to try again when the page cannot load", async () => {
    api.getMyStore.mockRejectedValueOnce(new Error("offline"));
    api.getMyStore.mockResolvedValue(store());
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Réessayer" }));
    await waitFor(() =>
      expect(screen.getByText("Prouvez que Chic Store est à vous.")).toBeInTheDocument(),
    );
  });

  it("reads in Arabic", async () => {
    api.getMyStore.mockResolvedValue(store());
    renderPage("ar");
    expect(await screen.findByText("أثبت أن Chic Store متجرك.")).toBeInTheDocument();
  });
});
