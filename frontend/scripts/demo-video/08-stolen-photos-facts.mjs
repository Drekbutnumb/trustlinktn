// Scene 8: stolen photos and the store page's facts record (demo-script steps 6 and 34).
// Personas: moderator, then chic_owner, then signed out. Read at run time: Chic's "photo used elsewhere" notification
// (GET /me/notifications) -> the copied image -> the moderator's /images/{id}/similar -> the registered original's evidence id.
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 8,
  slug: "stolen-photos-facts",
  title: "Copied photos, and the facts record",
  line: "A moderator sees where a registered photo was reused. The store's facts record is kept by the platform.",
  persona: "moderator",
  async run(s) {
    const { page } = s;
    const store = await s.api("chic_owner");
    const notes = (await store.get("/me/notifications?limit=100")).items;
    const copy = notes.find(
      (n) => n.kind === "photo_used_elsewhere" && /bestdeals/.test(n.payload?.store?.handle ?? ""),
    );
    if (!copy) throw new Error("no 'photo used elsewhere' notification for chic_owner");
    const mod = await s.api("moderator");
    const similar = await mod.get(`/moderation/images/${copy.payload.copy_image_id}/similar`);
    const original = similar.matches.find((m) => m.source === "original" && m.evidence_id);
    if (!original) throw new Error("no registered original among the matches");

    await s.goto(`/moderation/evidence/${original.evidence_id}?part=similar`, { settle: 2200 });
    await page.getByTestId("evidence-similar").waitFor({ state: "visible", timeout: 30000 });
    await s.hold(3200);
    await s.hover(page.getByText("Original enregistré").first(), { hold: 2000 });
    const cards = page.getByTestId("evidence-similar").getByText(/Photo de boutique/);
    await s.hover(cards.first(), { hold: 2600 });
    await s.hover(cards.nth(1), { hold: 3200 });

    await s.card("Now: the store is told", "Its registered photo shows up on another page.", 2400);
    await s.switchTo("chic_owner");
    await s.goto("/dashboard", { settle: 2200 });
    await s.hold(1800);
    await s.click(page.getByRole("button", { name: /Notifications/ }).first(), { after: 1200 });
    await s.hover(
      page.getByText("Une de vos photos enregistrées apparaît sur une autre boutique.").first(),
      { hold: 3500 },
    );
    await s.press("Escape", { after: 800 });
    await s.signOut();

    await s.card(
      "The store page, public",
      "The facts record is kept by TrustLinkTN. The store cannot edit it or hide it.",
      2600,
    );
    await s.goto("/stores/chic-store", { settle: 2200 });
    await s.hold(3000);
    await s.hover(page.getByText("FICHE DE FAITS").first(), { hold: 1800 });
    await s.hover(
      page.getByText("La boutique ne peut ni modifier ni cacher cette fiche.").first(),
      { hold: 2600 },
    );
    await s.click(page.getByText("D'où viennent ces chiffres ?").first(), { after: 1500 });
    await s.hold(3500);
    await s.press("Escape", { after: 800 });
    await s.click(
      page
        .getByRole("tab", { name: /Litiges/ })
        .or(page.getByRole("link", { name: /Litiges/ }))
        .first(),
      { after: 1500 },
    );
    await s.hold(3500);
  },
};

await runIfMain(import.meta.url, scene);
