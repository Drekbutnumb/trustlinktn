import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

import { deliveryOf, detailsOf, reference, renderCard, stepsOf, storeOf } from "./fixtures";

const stepButton = (name: RegExp) => screen.getByRole("button", { name });
const region = (name: RegExp) => screen.getByRole("region", { name });

describe("the header", () => {
  it("says how many steps are done, in the drawing's words", () => {
    renderCard({ steps: stepsOf() });
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "0 sur 4 : commençons par l'enseigne.",
    );
    expect(screen.getByText("MISE EN ROUTE")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Quatre choses avant de vendre, dans l'ordre que vous voulez. Votre page se construit à droite.",
      ),
    ).toBeInTheDocument();
  });

  it("counts a skipped product, and says all is ready at four", () => {
    const { unmount } = renderCard({
      steps: stepsOf({ identity: true, delivery: true, first_product: "skipped" }),
    });
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("3 sur 4 : plus qu'une.");
    unmount();
    renderCard({
      steps: stepsOf({ identity: true, delivery: true, returns: true, first_product: "skipped" }),
    });
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Tout est prêt. Levez le rideau quand vous voulez.",
    );
  });

  it("says quietly whether the last change is saved", () => {
    const { unmount } = renderCard({ saving: "saving" });
    expect(screen.getByRole("status")).toHaveTextContent("Enregistrement…");
    unmount();
    const second = renderCard({ saving: "saved" });
    expect(screen.getByRole("status")).toHaveTextContent("Enregistré");
    second.unmount();
    renderCard({ saving: "error", errors: { _: "network" } });
    expect(screen.getByRole("status")).toHaveTextContent("Non enregistré");
    expect(screen.getByRole("alert")).toHaveTextContent("Connexion impossible. Réessayez.");
  });
});

describe("the four steps", () => {
  it("shows to do / done / skipped from the server's steps", () => {
    renderCard({ steps: stepsOf({ delivery: true, first_product: "skipped" }), openStep: null });
    const chips = screen.getAllByText(/^(à faire|fait ✓|passé)$/).map((chip) => chip.textContent);
    expect(chips).toEqual(["à faire", "fait ✓", "à faire", "passé"]);
  });

  it("opens one step at a time through onOpenStep", () => {
    const { spies } = renderCard({ openStep: null });
    const identity = stepButton(/L'enseigne/);
    expect(identity).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(identity);
    expect(spies.onOpenStep).toHaveBeenLastCalledWith("identity");
    expect(identity).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(stepButton(/La livraison/));
    expect(spies.onOpenStep).toHaveBeenLastCalledWith("delivery");
    expect(stepButton(/L'enseigne/)).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(stepButton(/La livraison/));
    expect(spies.onOpenStep).toHaveBeenLastCalledWith(null);
  });

  it("says what was chosen under a done step", () => {
    renderCard({
      openStep: null,
      steps: stepsOf({ identity: true, delivery: true, returns: true }),
      details: detailsOf({
        store_type: "make",
        categories: ["fashion"],
        tagline: "Vêtements en lin, coupés et cousus à Tunis.",
        return_policy: "exchange_7d",
      }),
      delivery: deliveryOf({
        ships_from: "tunis",
        modes: ["carrier", "pickup"],
        fee_plan: "flat",
        flat_fee: "7.000",
      }),
    });
    expect(stepButton(/L'enseigne/)).toHaveTextContent(
      "Je fabrique · Fashion · Vêtements en lin, coupés et cousus à Tunis.",
    );
    expect(stepButton(/La livraison/)).toHaveTextContent(
      "depuis Tunis · un transporteur, retrait · 7 DT partout",
    );
    expect(stepButton(/Les retours/)).toHaveTextContent("Échange à 7 jours");
  });
});

describe("L'enseigne", () => {
  it("keeps the name of a store with a page read-only, with the drawing's line", () => {
    const { spies } = renderCard({ store: storeOf("page") });
    const name = screen.getByRole("textbox", { name: "Nom de la boutique" });
    expect(name).toHaveAttribute("readonly");
    expect(name).toHaveValue("Chic Store");
    fireEvent.change(name, { target: { value: "Autre" } });
    expect(spies.onDetailsChange).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Le nom vient de votre page vérifiée. Le changer demande une nouvelle vérification.",
      ),
    ).toBeInTheDocument();
  });

  it("lets a store born here change its name", () => {
    const { spies } = renderCard({
      store: storeOf("here"),
      details: detailsOf({ name: "Dar Jasmin" }),
    });
    const name = screen.getByRole("textbox", { name: "Nom de la boutique" });
    expect(name).not.toHaveAttribute("readonly");
    fireEvent.change(name, { target: { value: "Dar Jasmin Nabeul" } });
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ name: "Dar Jasmin Nabeul" });
    expect(
      screen.getByText("Le nom ne doit pas ressembler à une boutique déjà vérifiée."),
    ).toBeInTheDocument();
  });

  it("sends the line, and hints while it is shorter than the reference's minimum", () => {
    const { spies } = renderCard();
    const line = screen.getByRole("textbox", { name: "Votre boutique en une phrase" });
    fireEvent.change(line, { target: { value: "Lin cousu" } });
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ tagline: "Lin cousu" });
    expect(screen.getByText("10 caractères au moins.")).toBeInTheDocument();
    fireEvent.change(line, { target: { value: "Vêtements en lin" } });
    expect(screen.queryByText("10 caractères au moins.")).toBeNull();
  });

  it("picks the store type in a radio group and what it sells as checkboxes", () => {
    const { spies } = renderCard();
    const types = screen.getByRole("group", { name: "TYPE DE BOUTIQUE" });
    expect(within(types).getAllByRole("radio")).toHaveLength(4);
    fireEvent.click(within(types).getByRole("radio", { name: /Seconde main/ }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ store_type: "second" });

    const sells = screen.getByRole("group", { name: "CE QUE VOUS VENDEZ" });
    fireEvent.click(within(sells).getByRole("checkbox", { name: "Fashion" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ categories: ["fashion"] });
    fireEvent.click(within(sells).getByRole("checkbox", { name: "Beauté et soins" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ categories: ["fashion", "beauty"] });
    fireEvent.click(within(sells).getByRole("checkbox", { name: "Fashion" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ categories: ["beauty"] });
  });

  it("adds hashtags normalised, with Enter or Ajouter, and removes them", () => {
    const { spies } = renderCard();
    const field = screen.getByRole("textbox", { name: "Ajouter un hashtag" });
    fireEvent.change(field, { target: { value: "#Lin" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ hashtags: ["lin"] });
    expect(screen.getByText("HASHTAGS DE LA BOUTIQUE · 1 SUR 5")).toBeInTheDocument();
    expect(field).toHaveValue("");

    fireEvent.change(field, { target: { value: "Fait-Main" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ hashtags: ["lin", "faitmain"] });

    fireEvent.click(screen.getByRole("button", { name: "Retirer #lin" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ hashtags: ["faitmain"] });
  });

  it("refuses a hashtag the server would refuse, with the words of the error", () => {
    const { spies } = renderCard();
    const field = screen.getByRole("textbox", { name: "Ajouter un hashtag" });
    fireEvent.change(field, { target: { value: "a" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Un hashtag : 2 à 40 lettres ou chiffres, dont au moins une lettre.",
    );
    fireEvent.change(field, { target: { value: "tel22123456" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent("Pas de numéro de téléphone ici.");
    expect(spies.onDetailsChange).not.toHaveBeenCalled();
  });

  it("stops at the reference's limit: no field, no ideas", () => {
    renderCard({ details: detailsOf({ hashtags: ["a1", "b1", "c1", "d1", "e1"] }) });
    expect(screen.getByText("HASHTAGS DE LA BOUTIQUE · 5 SUR 5")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Ajouter un hashtag" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^\+ #/ })).toBeNull();
  });

  it("offers ideas by category and adds one", () => {
    const { spies } = renderCard({ details: detailsOf({ categories: ["fashion"] }) });
    fireEvent.click(screen.getByRole("button", { name: "+ #robe" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ hashtags: ["robe"] });
  });

  it("asks about the real shop, then its address, governorate, hours and Maps link", () => {
    const { spies } = renderCard();
    const shop = screen.getByRole("group", { name: "AVEZ-VOUS UN MAGASIN OÙ L'ON PEUT VENIR ?" });
    expect(screen.queryByRole("textbox", { name: "Adresse du magasin" })).toBeNull();
    fireEvent.click(within(shop).getByRole("radio", { name: "Oui, on peut venir" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ has_shop: true });

    fireEvent.change(screen.getByRole("textbox", { name: "Adresse du magasin" }), {
      target: { value: "12 rue des Jasmins, La Marsa" },
    });
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({
      shop_address: "12 rue des Jasmins, La Marsa",
    });

    const gov = screen.getByRole("button", { name: "Gouvernorat du magasin" });
    fireEvent.click(gov);
    expect(gov).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("group", { name: "Gouvernorat du magasin" });
    fireEvent.click(within(list).getByText("Sousse"), { detail: 1 });
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ shop_governorate: "sousse" });
    expect(screen.getByRole("button", { name: "Gouvernorat du magasin : Sousse" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    const hours = screen.getByRole("group", { name: "HORAIRES" });
    fireEvent.click(within(hours).getByRole("radio", { name: "Lun-Sam · 9 h-19 h" }));
    const picked = spies.onDetailsChange.mock.lastCall?.[0];
    expect(picked?.shop_hours?.days.mon).toEqual([["09:00", "19:00"]]);
    expect(picked?.shop_hours?.days.sun).toBeUndefined();
    // a second click on the picked one clears it
    fireEvent.click(within(hours).getByRole("radio", { name: "Lun-Sam · 9 h-19 h" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ shop_hours: null });
  });

  it("checks the Maps link while it is typed and only sends a real one", () => {
    const { spies } = renderCard({ details: detailsOf({ has_shop: true }) });
    const maps = screen.getByRole("textbox", { name: "Lien Google Maps" });
    expect(screen.getByText("facultatif")).toBeInTheDocument();
    spies.onDetailsChange.mockClear();
    fireEvent.change(maps, { target: { value: "facebook.com/chic" } });
    expect(screen.getByText("pas un lien Maps")).toBeInTheDocument();
    expect(maps).toHaveAttribute("aria-invalid", "true");
    expect(spies.onDetailsChange).not.toHaveBeenCalled();
    fireEvent.change(maps, { target: { value: "maps.app.goo.gl/demoChicStore" } });
    expect(screen.getByText("lien reconnu ✓")).toBeInTheDocument();
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({
      maps_url: "https://maps.app.goo.gl/demoChicStore",
    });
    expect(maps).toHaveValue("maps.app.goo.gl/demoChicStore");
    fireEvent.change(maps, { target: { value: "" } });
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ maps_url: "" });
  });

  it("picks a tint among the reference's, named", () => {
    const { spies } = renderCard();
    const tints = screen.getByRole("radiogroup", { name: "Couleur de votre page" });
    expect(within(tints).getAllByRole("radio")).toHaveLength(6);
    expect(within(tints).getByRole("radio", { name: "Sable" })).toBeChecked();
    fireEvent.click(within(tints).getByRole("radio", { name: "Prune" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ tint: "prune" });
  });

  it("imports a logo through the page, shows the work and the error", async () => {
    let finish: (() => void) | undefined;
    let fail: ((error: unknown) => void) | undefined;
    const { spies } = renderCard({
      onImportLogo: () =>
        new Promise<void>((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
    });
    const input = screen.getByLabelText("Importer un logo");
    const file = new File(["png"], "logo.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(spies.onImportLogo).toHaveBeenCalledWith(file);
    expect(screen.getByText("Importation…")).toBeInTheDocument();
    await act(async () => finish?.());
    expect(screen.queryByText("Importation…")).toBeNull();

    fireEvent.change(input, { target: { files: [file] } });
    await act(async () =>
      fail?.(new ApiError({ status: 422, code: "invalid_file_type", message: "no" })),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("PNG, JPG ou WebP seulement.");
  });

  it("shows an imported logo with Changer and Retirer", () => {
    const { spies } = renderCard({
      details: detailsOf({ logo: { id: "m1", url: "https://cdn.example/logo.png" } }),
    });
    expect(screen.getByLabelText("Changer le logo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retirer" }));
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ logo: null });
  });
});

describe("La livraison", () => {
  it("picks where the store ships from, with the map's dots following", () => {
    const { spies, container } = renderCard({ openStep: "delivery" });
    const from = screen.getByRole("group", { name: "VOUS EXPÉDIEZ DEPUIS" });
    expect(within(from).getAllByRole("radio")).toHaveLength(24);
    fireEvent.click(within(from).getByRole("radio", { name: "Nabeul" }));
    expect(spies.onDeliveryChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ ships_from: "nabeul" }),
    );
    const map = container.querySelector('[data-slot="dot-map"]');
    expect(map).toHaveAttribute("aria-hidden", "true");
    expect(map?.querySelectorAll("[data-gov]")).toHaveLength(24);
    expect(map?.querySelector('[data-gov="nabeul"]')).toHaveAttribute("data-look", "from");
    expect(map?.querySelector('[data-gov="sfax"]')).toHaveAttribute("data-look", "off");
  });

  it("turns modes on and off as checkboxes, a carrier lighting every dot", () => {
    const { spies, container } = renderCard({ openStep: "delivery" });
    const carrier = screen.getByRole("checkbox", { name: "Un transporteur" });
    expect(carrier).toHaveAccessibleDescription(
      "Connectez votre compte ColisExpress. Il encaisse et vous reverse.",
    );
    fireEvent.click(carrier);
    expect(spies.onDeliveryChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ modes: ["carrier"] }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Retrait en boutique" }));
    expect(spies.onDeliveryChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ modes: ["carrier", "pickup"] }),
    );
    expect(container.querySelector('[data-gov="sfax"]')).toHaveAttribute("data-look", "served");
  });

  it("picks a fee plan with its fees, in the drawing's words", () => {
    const { spies } = renderCard({ openStep: "delivery" });
    const plans = screen.getByRole("group", { name: "VOS FRAIS, POUR COMMENCER" });
    expect(
      within(plans)
        .getAllByRole("radio")
        .map((radio) => radio.parentElement?.textContent),
    ).toEqual(["7 DT partout", "7 DT, 9 DT au Sud", "Je règle par gouvernorat"]);
    fireEvent.click(within(plans).getByRole("radio", { name: "7 DT, 9 DT au Sud" }));
    expect(spies.onDeliveryChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ fee_plan: "flat_south", flat_fee: 7, south_fee: 9 }),
    );
  });

  it("opens the per-governorate grid, serves and prices governorates", () => {
    const { spies } = renderCard({ openStep: "delivery" });
    const toggle = screen.getByRole("button", { name: "Régler gouvernorat par gouvernorat" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const started = spies.onDeliveryChange.mock.lastCall?.[0];
    expect(started?.fee_plan).toBe("per_governorate");
    expect(started?.zones).toHaveLength(24);

    const grid = screen.getByRole("group", { name: "Régler gouvernorat par gouvernorat" });
    const sfax = within(grid).getByRole("checkbox", { name: "Sfax" });
    expect(sfax).toBeChecked();
    fireEvent.click(sfax);
    expect(
      spies.onDeliveryChange.mock.lastCall?.[0].zones.find((z) => z.governorate === "sfax"),
    ).toMatchObject({ served: false });
    expect(within(grid).getByRole("textbox", { name: "Frais pour Sfax, en DT" })).toBeDisabled();

    const gabes = within(grid).getByRole("textbox", { name: "Frais pour Gabès, en DT" });
    expect(gabes).toHaveValue("7");
    fireEvent.change(gabes, { target: { value: "9,5" } });
    fireEvent.blur(gabes);
    expect(
      spies.onDeliveryChange.mock.lastCall?.[0].zones.find((z) => z.governorate === "gabes"),
    ).toMatchObject({ fee: 9.5 });

    // a fee left empty goes back to the last one: a served governorate always has a fee
    const calls = spies.onDeliveryChange.mock.calls.length;
    fireEvent.change(gabes, { target: { value: "" } });
    fireEvent.blur(gabes);
    expect(gabes).toHaveValue("9,5");
    expect(spies.onDeliveryChange.mock.calls.length).toBe(calls);

    fireEvent.click(toggle);
    expect(screen.queryByRole("group", { name: "Régler gouvernorat par gouvernorat" })).toBeNull();
  });
});

describe("Les retours", () => {
  it("picks a ready rule (clearing the own words) or clears it on a second click", () => {
    const { spies } = renderCard({ openStep: "returns" });
    const rules = screen.getByRole("group", { name: "Les retours" });
    const exchange = within(rules).getByRole("radio", { name: /Échange à 7 jours/ });
    fireEvent.click(exchange);
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({
      return_policy: "exchange_7d",
      return_policy_text: "",
    });
    fireEvent.click(exchange);
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({ return_policy: null });
  });

  it("takes the store's own words, which replace a picked rule, with the length hint", () => {
    const { spies } = renderCard({
      openStep: "returns",
      details: detailsOf({ return_policy: "refund_7d" }),
    });
    const text = screen.getByRole("textbox", { name: "Votre politique de retour" });
    fireEvent.change(text, { target: { value: "Échange 3 jours" } });
    expect(spies.onDetailsChange).toHaveBeenLastCalledWith({
      return_policy_text: "Échange 3 jours",
      return_policy: null,
    });
    expect(screen.getByText("20 caractères au moins.")).toBeInTheDocument();
  });
});

describe("Un premier produit", () => {
  it("skips for now, then says passé without the button", async () => {
    const onSkipProduct = vi.fn().mockResolvedValue(undefined);
    const { spies, unmount } = renderCard({ openStep: "first_product", onSkipProduct });
    fireEvent.click(screen.getByRole("button", { name: "Passer pour l'instant" }));
    await act(async () => {});
    expect(spies.onSkipProduct).toHaveBeenCalledTimes(1);
    unmount();
    renderCard({ openStep: "first_product", steps: stepsOf({ first_product: "skipped" }) });
    expect(screen.queryByRole("button", { name: "Passer pour l'instant" })).toBeNull();
    expect(stepButton(/Un premier produit/)).toHaveTextContent("passé");
  });

  it("says why a skip failed", async () => {
    renderCard({
      openStep: "first_product",
      onSkipProduct: () =>
        Promise.reject(new ApiError({ status: 403, code: "store_not_verified", message: "no" })),
    });
    fireEvent.click(screen.getByRole("button", { name: "Passer pour l'instant" }));
    await act(async () => {});
    expect(screen.getByRole("alert")).toHaveTextContent("Vérifiez votre boutique d'abord.");
  });
});

describe("the server's errors", () => {
  it.each([
    [
      "tagline",
      "accusation_not_allowed",
      "identity",
      "Pas d'étiquette sur une personne : décrivez les faits.",
    ],
    ["tagline", "phone_number_not_allowed", "identity", "Pas de numéro de téléphone ici."],
    [
      "store_type",
      "unknown_code",
      "identity",
      "Ce choix n'est plus proposé : choisissez-en un autre.",
    ],
    ["hashtags", "too_many_hashtags", "identity", "5 hashtags au plus."],
    [
      "hashtags",
      "hashtag_invalid",
      "identity",
      "Un hashtag : 2 à 40 lettres ou chiffres, dont au moins une lettre.",
    ],
    ["flat_fee", "fee_required", "delivery", "Indiquez le prix de la livraison."],
    ["zones", "zone_duplicate", "delivery", "Un gouvernorat est là deux fois."],
    [
      "return_policy_text",
      "accusation_not_allowed",
      "returns",
      "Pas d'étiquette sur une personne : décrivez les faits.",
    ],
    ["name", "some_new_code", "identity", "Une erreur est survenue. Réessayez."],
  ] as const)("shows %s: %s in the drawing's words", (field, code, step, words) => {
    renderCard({ openStep: step, errors: { [field]: code } });
    expect(within(region(new RegExp(stepTitle(step)))).getByRole("alert")).toHaveTextContent(words);
  });

  it("shows the shop's errors in the shop block", () => {
    renderCard({
      details: detailsOf({ has_shop: true }),
      errors: { maps_url: "maps_link_invalid", shop_hours: "shop_hours_invalid" },
    });
    const alerts = screen.getAllByRole("alert").map((alert) => alert.textContent);
    expect(alerts).toContain("Pas un lien Google Maps.");
    expect(alerts).toContain("Ces horaires ne sont pas valables.");
  });
});

function stepTitle(step: "identity" | "delivery" | "returns") {
  return { identity: "L'enseigne", delivery: "La livraison", returns: "Les retours" }[step];
}

describe("Peut attendre", () => {
  it("links what can wait; a store born here may add a page elsewhere", () => {
    const { unmount } = renderCard({ store: storeOf("page") });
    const later = screen.getByRole("navigation", { name: "PEUT ATTENDRE" });
    expect(
      within(later)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Couverture et description",
      "Réponses prêtes",
      "Numéro professionnel",
      "Autres comptes",
      "Notifications",
    ]);
    expect(within(later).getByRole("link", { name: "Notifications" })).toHaveAttribute(
      "href",
      "/settings/notifications",
    );
    unmount();
    renderCard({ store: storeOf("here") });
    expect(screen.getByRole("link", { name: "Ajouter une page ailleurs" })).toBeInTheDocument();
  });
});

describe("languages and themes", () => {
  it("speaks Arabic right to left with the reference's Arabic labels", () => {
    renderCard({ locale: "ar" });
    expect(screen.getByText("الانطلاق")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /أصنع بنفسي/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 }).closest("[dir]")).toHaveAttribute(
      "dir",
      "rtl",
    );
  });

  it("speaks English", () => {
    renderCard({ locale: "en", openStep: "delivery" });
    expect(screen.getByText("GETTING STARTED")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "7 DT everywhere" })).toBeInTheDocument();
  });

  it("renders in light mode with the same structure", () => {
    document.documentElement.setAttribute("data-theme", "light");
    try {
      renderCard();
      expect(screen.getAllByRole("button", { expanded: false })).not.toHaveLength(0);
      expect(screen.getByRole("region", { name: /L'enseigne/ })).toBeVisible();
    } finally {
      document.documentElement.removeAttribute("data-theme");
    }
  });

  it("has no word the hard rules forbid", () => {
    const { container } = renderCard();
    expect(container.textContent ?? "").not.toMatch(/arnaque|escroc|fraud|scam|coupable|guilty/i);
  });
});

it("uses only the reference's lists (a new store type shows up)", () => {
  renderCard({
    reference: {
      ...reference,
      store_types: [
        ...reference.store_types,
        { code: "atelier", name: { fr: "Un atelier", ar: "ورشة", en: "A workshop" }, hint: null },
      ],
    },
  });
  expect(screen.getByRole("radio", { name: "Un atelier" })).toBeInTheDocument();
});
