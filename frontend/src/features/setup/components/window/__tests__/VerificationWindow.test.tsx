import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

import {
  checkOwnership,
  importOwnershipScreenshot,
  resendEmail,
  startOwnership,
} from "../../../api";
import type { StoreSetup } from "../../../api";
import type { DetailsDraft } from "../../../types";
import { verifyEmailCode } from "../api";
import { VerificationWindow } from "../VerificationWindow";
import {
  CHALLENGE_ID,
  CODE,
  PAGE_URL,
  draft,
  hereStore,
  pageStore,
  renderIntl,
  type TestLocale,
} from "./fixtures";

vi.mock("../../../api", () => ({
  checkOwnership: vi.fn(),
  importOwnershipScreenshot: vi.fn(),
  startOwnership: vi.fn(),
  resendEmail: vi.fn(),
}));
vi.mock("../api", () => ({ verifyEmailCode: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    useReference: () => ({
      status: "ready",
      data: {
        platforms: [{ code: "instagram", name: "Instagram" }],
        limits: { evidence_max_image_mb: 10 },
      },
      error: null,
      loading: false,
      reload: vi.fn(),
    }),
  };
});

const apiError = (code: string, status = 400, retryAfterSeconds: number | null = null) =>
  new ApiError({ status, code, message: code, retryAfterSeconds });

interface SetupOptions {
  /** What `refresh()` answers, one store per call (then the last one again). */
  after?: StoreSetup[];
  details?: DetailsDraft;
  locale?: TestLocale;
}

function setup(initial: StoreSetup, { after = [], details, locale = "fr" }: SetupOptions = {}) {
  const queue = [...after];
  const refresh = vi.fn<() => Promise<StoreSetup>>();
  const onClose = vi.fn();
  const onDone = vi.fn();
  const name = initial.kind === "here" ? "Dar Jasmin" : "Chic Store";

  function Harness() {
    const [store, setStore] = useState(initial);
    refresh.mockImplementation(async () => {
      const next = queue.length > 1 ? queue.shift()! : (queue[0] ?? store);
      setStore(next);
      return next;
    });
    return (
      <VerificationWindow
        store={store}
        details={details ?? draft(name)}
        open
        onClose={onClose}
        refresh={refresh}
        onDone={onDone}
        nativeLimits={{ open: 5, finished: 3 }}
      />
    );
  }

  const utils = renderIntl(<Harness />, locale);
  return { ...utils, refresh, onClose, onDone };
}

const dialog = () => screen.getByRole("dialog");
const heading = () => within(dialog()).getByRole("heading", { level: 3 });
const hint = () => document.querySelector('[data-slot="window-hint"]')!;
const live = () => document.querySelector('[data-slot="window-live"]')!;
const button = (name: string | RegExp) => within(dialog()).getByRole("button", { name });

beforeEach(() => {
  vi.mocked(checkOwnership).mockReset();
  vi.mocked(importOwnershipScreenshot).mockReset();
  vi.mocked(startOwnership).mockReset();
  vi.mocked(resendEmail).mockReset();
  vi.mocked(verifyEmailCode).mockReset();
  URL.createObjectURL = vi.fn(() => "blob:shot");
  URL.revokeObjectURL = vi.fn();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
});

afterEach(() => {
  vi.useRealTimers();
  document.documentElement.removeAttribute("data-theme");
});

describe("the window", () => {
  it("is a modal dialog named 'Vérifier votre boutique', with the store's kind and steps", () => {
    setup(pageStore());
    const win = screen.getByRole("dialog", { name: "Vérifier votre boutique" });
    expect(win).toHaveAttribute("aria-modal", "true");
    expect(win).toHaveAccessibleDescription("Publiez ce code sur votre page.");
    expect(within(win).getByText("Une boutique qui a déjà une page")).toBeInTheDocument();
    const steps = within(win).getAllByRole("listitem").slice(0, 3);
    expect(steps[0]).toHaveAttribute("aria-current", "step");
    expect(steps[0]).toHaveTextContent("Le codeà publier sur votre page");
    expect(within(win).getByText("ÉTAPE 1 SUR 3")).toBeInTheDocument();
  });

  it("closes with the X, 'Plus tard' and Escape (the lock stays: only onClose)", () => {
    const { onClose } = setup(pageStore());
    fireEvent.click(button("Fermer"));
    fireEvent.click(button("Plus tard"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

describe("a store with a page elsewhere", () => {
  it("pending: the code ticket, its 48 h, where to put it, copy", async () => {
    setup(pageStore());
    expect(heading()).toHaveTextContent("Publiez ce code sur votre page.");
    expect(within(dialog()).getByText(CODE, { selector: '[data-slot="code"]' })).toHaveAttribute(
      "dir",
      "ltr",
    );
    expect(document.querySelector('[data-slot="ttl"]')).toHaveTextContent("47 h 58");
    expect(within(dialog()).getByText(/Instagram · @chic\.store\.demo/)).toBeInTheDocument();

    const bio = button(/Dans la bio/);
    const post = button(/Dans une publication/);
    expect(bio).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(post);
    expect(post).toHaveAttribute("aria-pressed", "true");
    expect(bio).toHaveAttribute("aria-pressed", "false");
    expect(document.querySelector('[data-slot="code-chip"]')).toHaveAttribute("data-place", "post");
    expect(document.querySelector('[data-slot="mock-note"]')).toHaveTextContent(
      "Le code ira ici : dans une publication.",
    );

    fireEvent.click(button("Copier"));
    await waitFor(() => expect(button("Copié ✓")).toBeInTheDocument());
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(CODE);
    expect(hint()).toHaveTextContent("« Plus tard » garde votre compte comme celui d'un acheteur.");
  });

  it("'Vérifier maintenant' asks for a check, then the scanner reads the page", async () => {
    vi.mocked(checkOwnership).mockResolvedValue({} as never);
    const { refresh } = setup(pageStore(), { after: [pageStore({ state: "checking" })] });
    fireEvent.click(button("Vérifier maintenant"));
    await waitFor(() => expect(heading()).toHaveTextContent("Nous lisons votre page."));
    expect(checkOwnership).toHaveBeenCalledWith(CHALLENGE_ID);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(button("Lecture…")).toHaveAttribute("aria-disabled", "true");
    expect(document.querySelector('[data-slot="beam"]')).toBeInTheDocument();
    expect(within(dialog()).getByText("Page publique ouverte")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: "Plus tard" })).toBeNull();
  });

  it("checking: asks again every 3 s until the answer, then says it (code not found)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { refresh } = setup(pageStore({ state: "checking" }), {
      after: [pageStore({ state: "checking" }), pageStore({ last_check_result: "code_not_found" })],
    });
    expect(heading()).toHaveTextContent("Nous lisons votre page.");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(heading()).toHaveTextContent("Nous lisons votre page.");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(heading()).toHaveTextContent("Le code n'a pas été trouvé.");
    expect(live()).toHaveTextContent("Le code n'a pas été trouvé.");
    // no more asking once the reading is over
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9000);
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("not found: try again, or import a real screenshot and send it to a moderator", async () => {
    vi.mocked(checkOwnership).mockResolvedValue({} as never);
    vi.mocked(importOwnershipScreenshot).mockImplementation(async (_id, _file, onProgress) => {
      onProgress?.({ phase: "done", loaded: 1, total: 1, ratio: 1 });
      return {} as never;
    });
    const { refresh } = setup(pageStore({ last_check_result: "code_not_found" }), {
      after: [pageStore({ state: "review", method: "screenshot" })],
    });
    expect(
      within(dialog()).getByText("Nous n'avons pas trouvé le code sur votre page."),
    ).toBeInTheDocument();
    expect(hint()).toHaveTextContent("Deux choix : réessayer, ou importer une capture.");
    expect(button("Réessayer")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="code-chip"]')).toBeNull();

    const input = within(dialog()).getByLabelText("Importer une capture de ma page");
    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("accept", "image/png,image/jpeg,image/webp");
    const file = new File([new Uint8Array(356_352)], "ma-page.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });

    const picked = document.querySelector('[data-slot="shot-picked"]')!;
    expect(picked).toHaveTextContent("ma-page.png");
    expect(picked).toHaveTextContent("348 Ko · importée ✓ · elle part au modérateur");
    expect(document.querySelector('[data-slot="shot-thumb"]')).toHaveStyle({
      backgroundImage: 'url("blob:shot")',
    });

    fireEvent.click(button("Envoyer au modérateur"));
    await waitFor(() =>
      expect(heading()).toHaveTextContent("Un modérateur regarde votre capture d'écran."),
    );
    expect(importOwnershipScreenshot).toHaveBeenCalledWith(
      CHALLENGE_ID,
      file,
      expect.any(Function),
    );
    expect(refresh).toHaveBeenCalled();
    expect(checkOwnership).not.toHaveBeenCalled();
  });

  it("'Retirer' takes the picked file back; a file that is not an image is refused", () => {
    setup(pageStore({ last_check_result: "blocked" }));
    const input = () => within(dialog()).getByLabelText("Importer une capture de ma page");
    fireEvent.change(input(), {
      target: { files: [new File(["x"], "page.jpg", { type: "image/jpeg" })] },
    });
    expect(button("Envoyer au modérateur")).toBeInTheDocument();
    fireEvent.click(button("Retirer"));
    expect(document.querySelector('[data-slot="shot-picked"]')).toBeNull();
    expect(button("Réessayer")).toBeInTheDocument();

    fireEvent.change(input(), {
      target: { files: [new File(["x"], "facture.pdf", { type: "application/pdf" })] },
    });
    expect(document.querySelector('[data-slot="shot-picked"]')).toBeNull();
    expect(hint()).toHaveTextContent("Ce fichier n'est pas une image PNG ou JPG.");
    expect(hint()).toHaveAttribute("data-tone", "warn");
  });

  it("'Réessayer' reads the page again; too many readings says to import a screenshot", async () => {
    vi.mocked(checkOwnership).mockRejectedValue(apiError("too_many_checks"));
    setup(pageStore({ last_check_result: "code_not_found", attempts: 5 }));
    fireEvent.click(button("Réessayer"));
    await waitFor(() =>
      expect(hint()).toHaveTextContent("Trop de lectures pour ce code : importez une capture."),
    );
    expect(checkOwnership).toHaveBeenCalledWith(CHALLENGE_ID);
    expect(live()).toHaveTextContent("Trop de lectures pour ce code : importez une capture.");
    expect(heading()).toHaveTextContent("Le code n'a pas été trouvé.");
  });

  it("review: a moderator looks at the screenshot (< 24 h); 'Fermer' closes", () => {
    const { onClose } = setup(pageStore({ state: "review", method: "screenshot" }));
    expect(heading()).toHaveTextContent("Un modérateur regarde votre capture d'écran.");
    expect(
      within(dialog()).getByText(/Réponse en moins de 24 heures, dans vos notifications/),
    ).toBeInTheDocument();
    expect(within(dialog()).getByText("Capture importée")).toBeInTheDocument();
    expect(within(dialog()).getByText("moins de 24 heures")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: "Plus tard" })).toBeNull();
    const [, footerClose] = within(dialog()).getAllByRole("button", { name: "Fermer" });
    fireEvent.click(footerClose);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("review of a code read outside the bio: a moderator checks who posted it", () => {
    setup(
      pageStore({ state: "review", method: "bio_code", last_check_result: "code_in_page_body" }),
    );
    expect(heading()).toHaveTextContent("Un modérateur regarde votre page.");
    expect(
      within(dialog()).getByText(/pas dans la bio ni la description, où vous seul écrivez/),
    ).toBeInTheDocument();
    expect(within(dialog()).getByText("Code lu sur la page")).toBeInTheDocument();
    expect(within(dialog()).queryByText("Capture importée")).toBeNull();
    expect(within(dialog()).queryByText(/capture d'écran/)).toBeNull();
  });

  it("refused: the moderator's reason, then a new code for the same page", async () => {
    vi.mocked(startOwnership).mockResolvedValue({} as never);
    const { refresh } = setup(
      pageStore({ state: "refused", refused_reason: "Le code n'est pas visible." }),
      { after: [pageStore()] },
    );
    expect(heading()).toHaveTextContent("Un modérateur n'a pas accepté la capture.");
    expect(document.querySelector('[data-slot="refused-reason"]')).toHaveTextContent(
      "Sa raison : « Le code n'est pas visible. »",
    );
    fireEvent.click(button("Nouveau code"));
    await waitFor(() => expect(heading()).toHaveTextContent("Publiez ce code sur votre page."));
    expect(startOwnership).toHaveBeenCalledWith(PAGE_URL);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("expired: a new code; a page verified by someone else meanwhile goes to a moderator", async () => {
    vi.mocked(startOwnership).mockRejectedValue(apiError("store_already_verified", 409));
    setup(pageStore({ state: "expired" }));
    expect(heading()).toHaveTextContent("Le code a expiré.");
    expect(within(dialog()).getByText("Un code reste valable 48 heures.")).toBeInTheDocument();
    fireEvent.click(button("Nouveau code"));
    await waitFor(() =>
      expect(heading()).toHaveTextContent("Cette page est déjà vérifiée par quelqu'un d'autre."),
    );
    const moderator = within(dialog()).getByRole("link", { name: "Contacter un modérateur" });
    expect(moderator.getAttribute("href")).toMatch(/\/settings/);
    expect(hint()).toHaveTextContent("");
  });

  it("a reading that finds the page already verified by someone else: the same screen", () => {
    setup(pageStore({ last_check_result: "store_already_verified" }));
    expect(heading()).toHaveTextContent("Cette page est déjà vérifiée par quelqu'un d'autre.");
    expect(within(dialog()).getByText("Il regarde avec vous")).toBeInTheDocument();
  });

  it("verified: the seal on the window and on the page, the badge, what opens; 'Continuer'", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { onDone } = setup(pageStore({ state: "checking" }), {
      after: [pageStore({ state: "verified", code: null, expires_at: null })],
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(heading()).toHaveTextContent("Votre boutique est vérifiée.");
    expect(within(dialog()).getByText("C'EST FAIT")).toBeInTheDocument();
    expect(
      within(dialog()).getByText("Vous êtes le propriétaire vérifié de Chic Store."),
    ).toBeInTheDocument();
    expect(document.querySelectorAll('[data-slot="seal"]')).toHaveLength(2);
    expect(document.querySelector('[data-slot="badge-tag"]')).toHaveTextContent("Vérifiée");
    // the code stays on the page copy, found
    expect(document.querySelector('[data-slot="code-chip"]')).toHaveTextContent(`${CODE} ✓`);
    const unlocks = [...document.querySelectorAll("[data-unlock]")].map((li) => li.textContent);
    expect(unlocks).toEqual([
      "Produits",
      "Commandes",
      "Annonces",
      "Signaler un acheteur",
      "Vérifier un acheteur",
      "Page publique",
    ]);
    expect(hint()).toHaveTextContent("Il reste quatre choses à préparer avant de vendre.");
    expect(within(dialog()).queryByRole("button", { name: "Plus tard" })).toBeNull();
    fireEvent.click(button("Passer à la mise en route"));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("a store born here", () => {
  it("the envelope, the masked e-mail, six boxes, what is already verified", () => {
    setup(hereStore());
    expect(heading()).toHaveTextContent("Confirmez votre e-mail.");
    expect(within(dialog()).getByText("ÉTAPE 1 SUR 2")).toBeInTheDocument();
    expect(within(dialog()).getByText("Une boutique qui commence ici")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="envelope"]')).toBeInTheDocument();
    expect(within(dialog()).getByText("a••••@exemple.tn")).toHaveAttribute("dir", "ltr");
    expect(within(dialog()).getAllByRole("textbox", { name: /^Chiffre \d sur 6$/ })).toHaveLength(
      6,
    );
    expect(within(dialog()).getByText("Le nom « Dar Jasmin »")).toBeInTheDocument();
    expect(button("Confirmer")).toHaveAttribute("aria-disabled", "true");
    expect(hint()).toHaveTextContent("Tapez les 6 chiffres du message.");
    expect(hint()).toHaveAttribute("data-tone", "warn");
    expect(document.querySelector('[data-slot="mock-soon"]')).toHaveTextContent("badge à venir");
  });

  it("the sixth digit sends the code; then the seal and 'Vérifiée sur TrustLinkTN'", async () => {
    vi.mocked(verifyEmailCode).mockResolvedValue({ verified: true, native_store_verified: true });
    const { refresh } = setup(hereStore(), { after: [hereStore({ state: "verified" })] });
    const first = within(dialog()).getByRole("textbox", { name: "Chiffre 1 sur 6" });
    fireEvent.paste(first, { clipboardData: { getData: () => "482913" } });
    await waitFor(() => expect(heading()).toHaveTextContent("Votre boutique est vérifiée."));
    expect(verifyEmailCode).toHaveBeenCalledTimes(1);
    expect(verifyEmailCode).toHaveBeenCalledWith("482913");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(
      within(dialog()).getByText("Dar Jasmin est vérifiée sur TrustLinkTN."),
    ).toBeInTheDocument();
    expect(document.querySelector('[data-slot="badge-tag"]')).toHaveTextContent(
      "Vérifiée sur TrustLinkTN",
    );
    expect(document.querySelector('[data-slot="mock-tag"]')).toHaveTextContent(
      "Vérifiée sur TrustLinkTN",
    );
    expect(
      within(dialog()).getByText(/5 commandes en cours au plus\. Après 3 commandes terminées/),
    ).toBeInTheDocument();
  });

  it("a wrong code: 'Code incorrect.', the boxes empty again", async () => {
    vi.mocked(verifyEmailCode).mockRejectedValue(apiError("email_code_invalid"));
    setup(hereStore());
    fireEvent.paste(within(dialog()).getByRole("textbox", { name: "Chiffre 1 sur 6" }), {
      clipboardData: { getData: () => "111111" },
    });
    await waitFor(() => expect(hint()).toHaveTextContent("Code incorrect."));
    expect(live()).toHaveTextContent("Code incorrect.");
    const boxes = within(dialog()).getAllByRole("textbox", { name: /^Chiffre/ });
    expect(boxes.map((b) => (b as HTMLInputElement).value).join("")).toBe("");
    expect(boxes[0]).toHaveAttribute("aria-invalid", "true");
  });

  it("too many tries: the wait is said and 'Confirmer' waits it out", async () => {
    vi.mocked(verifyEmailCode).mockRejectedValue(apiError("rate_limited", 429, 90));
    setup(hereStore());
    fireEvent.paste(within(dialog()).getByRole("textbox", { name: "Chiffre 1 sur 6" }), {
      clipboardData: { getData: () => "222222" },
    });
    await waitFor(() =>
      expect(hint()).toHaveTextContent("Trop de demandes. Réessayez dans 2 min."),
    );
    expect(button("Confirmer")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button("Confirmer"));
    expect(verifyEmailCode).toHaveBeenCalledTimes(1);
  });

  it("'Renvoyer le message' sends the e-mail again", async () => {
    vi.mocked(resendEmail).mockResolvedValue(undefined);
    setup(hereStore());
    fireEvent.click(button("Renvoyer le message"));
    await waitFor(() => expect(button("renvoyé ✓")).toBeInTheDocument());
    expect(resendEmail).toHaveBeenCalledTimes(1);
  });

  it("an e-mail confirmed meanwhile (by the link): the seal, no error line", async () => {
    vi.mocked(resendEmail).mockRejectedValue(apiError("email_already_verified", 409));
    const { refresh } = setup(hereStore(), { after: [hereStore({ state: "verified" })] });
    fireEvent.click(button("Renvoyer le message"));
    await waitFor(() => expect(heading()).toHaveTextContent("Votre boutique est vérifiée."));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(hint()).toHaveTextContent("Il reste quatre choses à préparer avant de vendre.");
    expect(hint()).toHaveAttribute("data-tone", "muted");
  });
});

describe("languages and themes", () => {
  it("Arabic: right to left, the code and the handle stay left to right", () => {
    setup(pageStore(), { locale: "ar" });
    expect(screen.getByRole("dialog", { name: "التحقق من متجرك" })).toBeInTheDocument();
    expect(heading()).toHaveTextContent("انشر هذا الرمز على صفحتك.");
    expect(within(dialog()).getByText(CODE, { selector: '[data-slot="code"]' })).toHaveAttribute(
      "dir",
      "ltr",
    );
    expect(document.querySelector('[data-slot="ttl"]')).toHaveTextContent("47 س 58 د");
  });

  it("English: the same screens", () => {
    setup(hereStore(), { locale: "en" });
    expect(heading()).toHaveTextContent("Confirm your e-mail.");
    expect(within(dialog()).getByRole("textbox", { name: "Digit 1 of 6" })).toBeInTheDocument();
  });

  it("light theme renders the same window (colours are tokens)", () => {
    document.documentElement.setAttribute("data-theme", "light");
    setup(pageStore());
    expect(screen.getByRole("dialog", { name: "Vérifier votre boutique" })).toBeInTheDocument();
  });
});
