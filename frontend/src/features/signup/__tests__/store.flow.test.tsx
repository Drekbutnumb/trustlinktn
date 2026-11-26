// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import { renderIntl } from "./profile-helpers";
import { DoneStep } from "../components/profile/DoneStep";
import { ProfileStep } from "../components/profile/ProfileStep";
import { SignupFlowProvider, useSignupFlow, type SignupFlow } from "../hooks/useSignupFlow";
import { forgetStoreReceipts } from "../hooks/useStoreReceipt";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/sign-up",
    useParams: () => ({ locale: "fr" }),
    useSearchParams: () => new URLSearchParams(),
    useRouter: () => ({
      push: router.push,
      replace: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
      refresh: vi.fn(),
      prefetch: vi.fn(),
    }),
  };
});

const api = vi.hoisted(() => ({
  signupStart: vi.fn(),
  signupVerifyPhone: vi.fn(),
  signup: vi.fn(),
  getMe: vi.fn(),
  nicknameAvailable: vi.fn(),
}));
vi.mock("@/lib/api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/auth")>()),
  ...api,
}));

const uploads = vi.hoisted(() => ({ uploadEvidence: vi.fn() }));
vi.mock("@/lib/api/uploads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/uploads")>()),
  ...uploads,
}));

const storeApi = vi.hoisted(() => ({
  submitStoreScreenshot: vi.fn(),
  checkStoreChallenge: vi.fn(),
  getStoreChallenge: vi.fn(),
  getStoreReceipt: vi.fn((): Promise<unknown> => Promise.reject(new Error("no reading"))),
  withdrawStoreChallenge: vi.fn(),
  getNativeStoreLimits: vi.fn(() =>
    Promise.resolve({ openOrdersMax: 5, finishedOrdersToUnlock: 3 }),
  ),
}));
vi.mock("../api", () => storeApi);

const flowRef: { current: SignupFlow | null } = { current: null };
const flow = () => flowRef.current!;

function Harness() {
  const value = useSignupFlow();
  useEffect(() => {
    flowRef.current = value;
  });
  if (value.state.step === "profile") return <ProfileStep />;
  if (value.state.step === "done") return <DoneStep />;
  return <p data-testid="step">{value.state.step}</p>;
}

async function openProfile() {
  renderIntl(
    <SignupFlowProvider>
      <Harness />
    </SignupFlowProvider>,
  );
  act(() => flow().actions.setPhone("22 123 456"));
  await act(() => flow().actions.sendCode());
  act(() => flow().actions.setCode("482913"));
  await screen.findByRole("radiogroup", {}, { timeout: 3000 });
}

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(input(label), { target: { value } });

async function fillCommon() {
  type("Nom complet", "Amira Ben Salah");
  type("Pseudo", "amira.tn");
  await screen.findByText("Disponible");
  type("E-mail", "amira@exemple.tn");
  type("Mot de passe", "jasmin-mer-47");
  type("Confirmer", "jasmin-mer-47");
}

const pickTile = (name: RegExp) => fireEvent.click(screen.getByRole("radio", { name }));
const createAccount = () =>
  fireEvent.click(screen.getByRole("button", { name: /Créer mon compte/ }));

const SIGNUP_OK = {
  access_token: "a",
  token_type: "bearer",
  expires_in: 900,
  refresh_token: null,
  user_id: "u1",
  role: "user",
  is_new: true,
  email_verification_sent: true,
  store_challenge: null,
  native_store: null,
};

const NATIVE_STORE = {
  profile_id: "p1",
  slug: "dar-jasmin",
  url: "https://trustlink.tn/stores/dar-jasmin",
  name: "Dar Jasmin",
};

const CHALLENGE = {
  challenge_id: "c1",
  code: "TL-7F3K9M",
  expires_at: new Date(Date.now() + 48 * 3_600_000).toISOString(),
  platform: "instagram",
  handle: "chic.store.demo",
};

const apiError = (status: number, code: string, details: Record<string, unknown> = {}) =>
  new ApiError({ status, code, message: code, details });

beforeEach(() => {
  forgetStoreReceipts();
  flowRef.current = null;
  router.push.mockReset();
  for (const mock of [
    ...Object.values(api),
    ...Object.values(uploads),
    ...Object.values(storeApi),
  ]) {
    mock.mockReset();
  }
  api.signupStart.mockResolvedValue({ expires_in: 300 });
  api.signupVerifyPhone.mockResolvedValue({ signup_token: "tok", expires_in: 900 });
  api.getMe.mockResolvedValue(null);
  api.nicknameAvailable.mockResolvedValue({ available: true, reason: null });
});

describe("a store born here, with the real flow", () => {
  it("sends its name and no link, and ends on the e-mail confirmation", async () => {
    api.signup.mockResolvedValue({ ...SIGNUP_OK, native_store: NATIVE_STORE });
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    pickTile(/Non, elle commence ici/);
    expect(flow().state.storeKind).toBe("here");
    type("Nom de votre boutique", "  Dar Jasmin ");
    await fillCommon();
    expect(screen.getByText(/Bon nom pour l'instant./)).toBeVisible();
    createAccount();

    await screen.findByText(/commence ici : sa vérification, c'est votre e-mail/);
    expect(api.signup).toHaveBeenCalledOnce();
    const body = api.signup.mock.calls[0][1];
    expect(body).toMatchObject({
      account_type: "store",
      store_kind: "here",
      store_name: "Dar Jasmin",
      email: "amira@exemple.tn",
    });
    expect(body).not.toHaveProperty("store_url");
    await waitFor(() =>
      expect(flow().state.result).toMatchObject({
        storeKind: "here",
        storeChallenge: null,
        nativeStore: { profileId: "p1", slug: "dar-jasmin", name: "Dar Jasmin" },
      }),
    );
    expect(document.querySelector('[data-slot="native-ending"]')).toHaveTextContent("Dar Jasmin");
    expect(document.querySelector('[data-slot="native-email"]')).toHaveTextContent(
      "a•••@exemple.tn",
    );
  });

  it("sends the link of a store with a page as `store_kind: page`", async () => {
    api.signup.mockResolvedValue({ ...SIGNUP_OK, store_challenge: CHALLENGE });
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    type("Lien de votre boutique", "instagram.com/chic.store.demo");
    await fillCommon();
    createAccount();

    await screen.findByText("TL-7F3K9M");
    const body = api.signup.mock.calls[0][1];
    expect(body).toMatchObject({
      account_type: "store",
      store_kind: "page",
      store_url: "instagram.com/chic.store.demo",
    });
    expect(body).not.toHaveProperty("store_name");
  });

  it("keeps what was typed for each kind when the tiles are switched", async () => {
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    type("Lien de votre boutique", "instagram.com/chic.store.demo");
    pickTile(/Non, elle commence ici/);
    type("Nom de votre boutique", "Dar Jasmin");
    pickTile(/Oui, elle a une page/);
    expect(input("Lien de votre boutique").value).toBe("instagram.com/chic.store.demo");
    pickTile(/Non, elle commence ici/);
    expect(input("Nom de votre boutique").value).toBe("Dar Jasmin");
  });

  it("sends no store data for a buyer", async () => {
    api.signup.mockResolvedValue(SIGNUP_OK);
    await openProfile();
    await fillCommon();
    createAccount();
    await screen.findByText(/Vous pouvez vérifier des numéros/);
    const body = api.signup.mock.calls[0][1];
    expect(body.store_url).toBeNull();
    expect(body).not.toHaveProperty("store_kind");
    expect(body).not.toHaveProperty("store_name");
  });

  it("brings a name that looks like a verified store back under its field, with the focus", async () => {
    api.signup.mockRejectedValue(apiError(409, "store_name_taken"));
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    pickTile(/Non, elle commence ici/);
    type("Nom de votre boutique", "Chic Store");
    await fillCommon();
    createAccount();

    await screen.findByText(
      "Ce nom ressemble à une boutique déjà vérifiée : choisissez-en un autre.",
    );
    await waitFor(() => expect(document.activeElement).toBe(input("Nom de votre boutique")));
    expect(flow().state.step).toBe("profile");
    type("Nom de votre boutique", "Chic Store Tunis");
    expect(screen.getByText(/Bon nom pour l'instant./)).toBeVisible();
  });

  it.each([
    ["store_name_required", 422, {}, "Donnez un nom à votre boutique."],
    [
      "phone_number_not_allowed",
      422,
      { field: "store_name" },
      "Pas de numéro de téléphone dans le nom d'une boutique.",
    ],
    [
      "accusation_not_allowed",
      422,
      {},
      "Ce nom contient un mot qui juge une personne : choisissez-en un autre.",
    ],
  ])("puts %s under the name", async (code, status, details, text) => {
    api.signup.mockRejectedValue(apiError(status, code, details));
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    pickTile(/Non, elle commence ici/);
    type("Nom de votre boutique", "Dar Jasmin");
    await fillCommon();
    createAccount();
    await screen.findByText(text);
    await waitFor(() => expect(flow().state.fieldErrors.storeName).toBe(code));
  });

  it("does not blame the name for a refusal of something else", async () => {
    api.signup.mockRejectedValue(apiError(422, "phone_number_not_allowed", { field: "nickname" }));
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    pickTile(/Non, elle commence ici/);
    type("Nom de votre boutique", "Dar Jasmin");
    await fillCommon();
    createAccount();
    await waitFor(() => expect(flow().state.submitting).toBe(false));
    expect(flow().state.fieldErrors.storeName).toBeUndefined();
    expect(flow().state.formError).toBe("phone_number_not_allowed");
  });

  it("drops the refusal of the field that goes away when the tile changes", async () => {
    api.signup.mockRejectedValue(apiError(409, "store_name_taken"));
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    pickTile(/Non, elle commence ici/);
    type("Nom de votre boutique", "Chic Store");
    await fillCommon();
    createAccount();
    await screen.findByText(/Ce nom ressemble à une boutique déjà vérifiée/);
    pickTile(/Oui, elle a une page/);
    expect(flow().state.fieldErrors).toEqual({});
    pickTile(/Non, elle commence ici/);
    expect(screen.queryByText(/Ce nom ressemble à une boutique déjà vérifiée/)).toBeNull();
  });
});

describe('"J\'ai ouvert le lien" of a store born here', () => {
  async function openNativeEnding() {
    api.signup.mockResolvedValue({ ...SIGNUP_OK, native_store: NATIVE_STORE });
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    pickTile(/Non, elle commence ici/);
    type("Nom de votre boutique", "Dar Jasmin");
    await fillCommon();
    createAccount();
    await screen.findByRole("button", { name: "J'ai ouvert le lien" });
    api.getMe.mockClear();
  }

  it("shows the verified line once /me says the e-mail is confirmed", async () => {
    await openNativeEnding();
    api.getMe.mockResolvedValue({ email_verified: true });
    fireEvent.click(screen.getByRole("button", { name: "J'ai ouvert le lien" }));
    expect(flow().state.emailCheck.status).toBe("checking");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "E-mail confirmé : Dar Jasmin est vérifiée sur TrustLinkTN.",
    );
    expect(api.getMe).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Continuer vers ma boutique" })).toHaveAttribute(
      "href",
      ROUTES.setup,
    );
    expect(screen.queryByRole("button", { name: "J'ai ouvert le lien" })).toBeNull();
  });

  it("says it is not confirmed yet, and lets the user try again", async () => {
    await openNativeEnding();
    api.getMe.mockResolvedValue({ email_verified: false });
    fireEvent.click(screen.getByRole("button", { name: "J'ai ouvert le lien" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Pas encore confirmé : ouvrez le lien de l'e-mail que nous venons d'envoyer, puis réessayez.",
    );
    expect(flow().state.emailCheck.status).toBe("not_yet");

    api.getMe.mockResolvedValue({ email_verified: true });
    fireEvent.click(screen.getByRole("button", { name: "J'ai ouvert le lien" }));
    await screen.findByRole("status");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says why when /me cannot be read", async () => {
    await openNativeEnding();
    api.getMe.mockRejectedValue(apiError(0, "network_error"));
    fireEvent.click(screen.getByRole("button", { name: "J'ai ouvert le lien" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Connexion impossible"),
    );
    await waitFor(() =>
      expect(flow().state.emailCheck).toEqual({ status: "failed", error: "network_error" }),
    );
  });

  it("does not ask twice while a check is running", async () => {
    await openNativeEnding();
    let finish: (value: unknown) => void = () => {};
    api.getMe.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    fireEvent.click(screen.getByRole("button", { name: "J'ai ouvert le lien" }));
    const busy = await screen.findByRole("button", { name: /Vérification…/ });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(busy);
    expect(api.getMe).toHaveBeenCalledOnce();
    await act(async () => finish({ email_verified: true }));
    await screen.findByRole("status");
  });
});

describe("the code check of a store with a page", () => {
  async function openPageEnding() {
    api.signup.mockResolvedValue({ ...SIGNUP_OK, store_challenge: CHALLENGE });
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    type("Lien de votre boutique", "instagram.com/chic.store.demo");
    await fillCommon();
    createAccount();
    await screen.findByText("TL-7F3K9M");
  }

  it("shows the store verified when the check was already finished in the background", async () => {
    await openPageEnding();
    storeApi.checkStoreChallenge.mockRejectedValue(
      new ApiError({ status: 409, code: "challenge_closed", message: "closed" }),
    );
    storeApi.getStoreChallenge.mockResolvedValue({ status: "verified" });
    fireEvent.click(screen.getByRole("button", { name: "Vérifier maintenant" }));
    expect(await screen.findByText(/Code trouvé/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText("Cette vérification est déjà terminée.")).toBeNull();
  });

  it("shows what the check read, and 'not my account' undoes the verification", async () => {
    await openPageEnding();
    storeApi.checkStoreChallenge.mockResolvedValue({ status: "verified" });
    storeApi.getStoreReceipt.mockResolvedValue({
      challenge_id: "c1",
      status: "verified",
      store: { platform: "instagram", handle: "chic.store.demo" },
      taken_at: "2026-11-16T10:00:00Z",
      title: "Chic Store",
      description: "Bio TL-7F3K9M livraison 24 gouvernorats",
      screenshot_url: "http://127.0.0.1:8333/shot.png",
      bio_url: "http://127.0.0.1:8333/shot-bio.png",
      picture_url: "http://127.0.0.1:8333/logo.jpg",
      expires_in: 600,
    });
    storeApi.withdrawStoreChallenge.mockResolvedValue({ status: "withdrawn" });
    fireEvent.click(screen.getByRole("button", { name: "Vérifier maintenant" }));
    const receipt = await screen.findByTestId("store-receipt");
    expect(screen.getByTestId("store-receipt-picture")).toHaveAttribute(
      "src",
      "http://127.0.0.1:8333/shot-bio.png",
    );
    expect(receipt).not.toHaveTextContent("TL-7F3K9M livraison");

    fireEvent.click(screen.getByRole("button", { name: "Ce n'est pas mon compte" }));
    fireEvent.click(screen.getByRole("button", { name: "Non" }));
    expect(storeApi.withdrawStoreChallenge).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ce n'est pas mon compte" }));
    fireEvent.click(screen.getByRole("button", { name: "Oui, annuler" }));
    expect(
      await screen.findByText("Vérification annulée : votre compte reste un compte acheteur."),
    ).toBeInTheDocument();
    expect(storeApi.withdrawStoreChallenge).toHaveBeenCalledWith(CHALLENGE.challenge_id);
    expect(screen.queryByText(/Code trouvé/)).toBeNull();
  });

  it("keeps the store verified and says so when the undo fails", async () => {
    await openPageEnding();
    storeApi.checkStoreChallenge.mockResolvedValue({ status: "verified" });
    storeApi.withdrawStoreChallenge.mockRejectedValue(new Error("down"));
    fireEvent.click(screen.getByRole("button", { name: "Vérifier maintenant" }));
    await screen.findByText(/Code trouvé/);
    fireEvent.click(screen.getByRole("button", { name: "Ce n'est pas mon compte" }));
    fireEvent.click(screen.getByRole("button", { name: "Oui, annuler" }));
    expect(
      await screen.findByText("Impossible d'annuler pour le moment. Réessayez."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Code trouvé/)).toBeInTheDocument();
  });

  it("still says it is finished when the store is not verified", async () => {
    await openPageEnding();
    storeApi.checkStoreChallenge.mockRejectedValue(
      new ApiError({ status: 409, code: "challenge_closed", message: "closed" }),
    );
    storeApi.getStoreChallenge.mockResolvedValue({ status: "expired" });
    fireEvent.click(screen.getByRole("button", { name: "Vérifier maintenant" }));
    expect(await screen.findByText("Cette vérification est déjà terminée.")).toBeInTheDocument();
  });
});

describe("the screenshot import of a store with a page", () => {
  const file = (name = "bio.png", type = "image/png", bytes = 348 * 1024) =>
    new File([new Uint8Array(bytes)], name, { type });

  const picker = () => screen.getByLabelText("Importer une capture de ma page") as HTMLInputElement;
  const pick = (f: File) => fireEvent.change(picker(), { target: { files: [f] } });
  const shotRow = () => document.querySelector('[data-slot="shot-import"]') as HTMLElement;

  async function openPageEnding() {
    api.signup.mockResolvedValue({ ...SIGNUP_OK, store_challenge: CHALLENGE });
    await openProfile();
    act(() => flow().actions.setAccountType("store"));
    type("Lien de votre boutique", "instagram.com/chic.store.demo");
    await fillCommon();
    createAccount();
    await screen.findByText("TL-7F3K9M");
  }

  beforeEach(() => {
    Object.defineProperty(URL, "createObjectURL", {
      value: vi.fn(() => "blob:shot-1"),
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: vi.fn(),
      configurable: true,
      writable: true,
    });
  });

  it("opens a real file picker that takes images only", async () => {
    await openPageEnding();
    expect(picker()).toHaveAttribute("type", "file");
    expect(picker()).toHaveAttribute("accept", "image/png,image/jpeg,image/webp");
    expect(shotRow()).toHaveAttribute("data-state", "none");
    expect(shotRow()).toHaveTextContent("Pas possible ? Importez une capture de votre page");
    expect(shotRow()).toHaveTextContent(
      "On doit y voir le code. Un modérateur vérifie, en moins de 24 heures. PNG ou JPG.",
    );
  });

  it("imports the file for real, then shows it back with its size", async () => {
    let done: (value: unknown) => void = () => {};
    uploads.uploadEvidence.mockReturnValue(new Promise((resolve) => (done = resolve)));
    await openPageEnding();
    pick(file("capture-bio.png"));

    expect(uploads.uploadEvidence).toHaveBeenCalledOnce();
    const [sent, options] = uploads.uploadEvidence.mock.calls[0];
    expect((sent as File).name).toBe("capture-bio.png");
    expect(options).toMatchObject({ kind: "profile_screenshot" });
    expect(shotRow()).toHaveAttribute("data-state", "uploading");
    expect(shotRow()).toHaveTextContent("capture-bio.png");
    expect(shotRow()).toHaveTextContent("348 Ko · importation…");
    expect(
      (shotRow().querySelector('[data-slot="shot-thumb"]') as HTMLElement).style.backgroundImage,
    ).toContain("blob:shot-1");
    expect(screen.getByRole("button", { name: "Continuer" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    await act(async () => done({ id: "ev1", status: "uploaded" }));
    expect(shotRow()).toHaveAttribute("data-state", "ready");
    expect(shotRow()).toHaveTextContent(
      "348 Ko · importée ✓ · un modérateur vérifie, en moins de 24 heures",
    );
    expect(flow().state.shot).toMatchObject({
      status: "ready",
      evidenceId: "ev1",
      size: 348 * 1024,
    });
    expect(storeApi.submitStoreScreenshot).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Retirer" })).toBeVisible();
  });

  it("says a size over one megabyte in megabytes", async () => {
    uploads.uploadEvidence.mockResolvedValue({ id: "ev1" });
    await openPageEnding();
    pick(file("big.jpg", "image/jpeg", 1.25 * 1024 * 1024));
    await waitFor(() => expect(shotRow()).toHaveAttribute("data-state", "ready"));
    expect(shotRow()).toHaveTextContent("1,3 Mo · importée ✓");
  });

  it('drops the file with "Retirer" and takes the picker back, the same file can be picked again', async () => {
    uploads.uploadEvidence.mockResolvedValue({ id: "ev1" });
    await openPageEnding();
    pick(file());
    await waitFor(() => expect(shotRow()).toHaveAttribute("data-state", "ready"));

    fireEvent.click(screen.getByRole("button", { name: "Retirer" }));
    expect(shotRow()).toHaveAttribute("data-state", "none");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:shot-1");
    expect(flow().state.shot.evidenceId).toBeNull();
    expect(picker()).toBeInTheDocument();
    expect(storeApi.submitStoreScreenshot).not.toHaveBeenCalled();

    uploads.uploadEvidence.mockResolvedValue({ id: "ev2" });
    pick(file());
    await waitFor(() => expect(flow().state.shot.evidenceId).toBe("ev2"));
  });

  it("ignores the answer of an import that was removed while it went up", async () => {
    let done: (value: unknown) => void = () => {};
    uploads.uploadEvidence.mockReturnValue(new Promise((resolve) => (done = resolve)));
    await openPageEnding();
    pick(file());
    fireEvent.click(screen.getByRole("button", { name: "Retirer" }));
    expect(
      (uploads.uploadEvidence.mock.calls[0][1] as { signal: AbortSignal }).signal.aborted,
    ).toBe(true);
    await act(async () => done({ id: "ev1" }));
    expect(shotRow()).toHaveAttribute("data-state", "none");
    expect(flow().state.shot.evidenceId).toBeNull();
  });

  it("refuses a file that is not an image before any upload", async () => {
    await openPageEnding();
    pick(file("notes.pdf", "application/pdf"));
    expect(uploads.uploadEvidence).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cette capture doit être une image PNG, JPG ou WebP.",
    );
    expect(shotRow()).toHaveAttribute("data-state", "none");
  });

  it.each([
    ["file_too_large", "Cette capture est trop lourde : choisissez-en une plus légère."],
    ["upload_missing", "L'importation n'a pas abouti. Réessayez."],
    ["rate_limited", "Trop de demandes. Réessayez dans quelques minutes."],
  ])("says why an import failed (%s), and the picker comes back", async (code, text) => {
    uploads.uploadEvidence.mockRejectedValue(apiError(422, code));
    await openPageEnding();
    pick(file());
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(shotRow()).toHaveAttribute("data-state", "none");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:shot-1");
    expect(picker()).toBeInTheDocument();
  });

  it('hands the screenshot to the moderators with "Continuer", then goes to the set-up page', async () => {
    uploads.uploadEvidence.mockResolvedValue({ id: "ev1" });
    let sent: (value: unknown) => void = () => {};
    storeApi.submitStoreScreenshot.mockReturnValue(new Promise((resolve) => (sent = resolve)));
    await openPageEnding();
    pick(file());
    await waitFor(() => expect(shotRow()).toHaveAttribute("data-state", "ready"));

    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await waitFor(() => expect(storeApi.submitStoreScreenshot).toHaveBeenCalledWith("c1", "ev1"));
    await waitFor(() => expect(shotRow()).toHaveAttribute("data-state", "sending"));
    expect(shotRow()).toHaveTextContent("348 Ko · envoi au modérateur…");
    expect(screen.getByRole("button", { name: "Retirer" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(storeApi.submitStoreScreenshot).toHaveBeenCalledOnce();
    expect(router.push).not.toHaveBeenCalled();

    await act(async () => sent({ status: "pending_review" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledOnce());
    expect(router.push.mock.calls[0][0]).toBe(ROUTES.setup);
    expect(flow().state.storeVerification.status).toBe("pending_review");
  });

  it("stays on the page and says why when the hand-over fails, the file stays", async () => {
    uploads.uploadEvidence.mockResolvedValue({ id: "ev1" });
    storeApi.submitStoreScreenshot.mockRejectedValue(apiError(400, "challenge_expired"));
    await openPageEnding();
    pick(file());
    await waitFor(() => expect(shotRow()).toHaveAttribute("data-state", "ready"), {
      timeout: 5_000,
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(await screen.findByRole("alert", {}, { timeout: 5_000 })).toHaveTextContent(
      "Le code a expiré. Vous pourrez en demander un nouveau depuis votre espace boutique.",
    );
    expect(router.push).not.toHaveBeenCalled();
    expect(shotRow()).toHaveAttribute("data-state", "ready");
    expect(flow().state.shot.evidenceId).toBe("ev1");

    storeApi.submitStoreScreenshot.mockResolvedValue({ status: "pending_review" });
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledOnce(), { timeout: 5_000 });
  });

  it("revokes the thumbnail when the sign-up starts over", async () => {
    uploads.uploadEvidence.mockResolvedValue({ id: "ev1" });
    await openPageEnding();
    pick(file());
    await waitFor(() => expect(shotRow()).toHaveAttribute("data-state", "ready"));
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    act(() => flow().actions.reset());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:shot-1");
  });
});
