// Scene 10: communities: a post read signed out, and an accusation blocked with "file a claim" instead
// (demo-script steps 12, 13 and 24). Personas: signed out, then buyer_karim.
// Read at run time: GET /feed -> the question with an accepted answer about Chic Store.
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 10,
  slug: "communities",
  title: "Communities: talk about facts, not people",
  line: "A question with an accepted answer. A label or a phone number is refused: file a claim instead.",
  async run(s) {
    const { page } = s;
    const api = await s.api("buyer_amira");
    const feed = (await api.get("/feed?tab=latest&limit=40")).items;
    const post =
      feed.find((p) => p.has_accepted_answer && /Chic Store/.test(p.title)) ??
      feed.find((p) => p.has_accepted_answer);
    if (!post) throw new Error("no post with an accepted answer in the feed");

    await s.goto("/home?feed=community", { settle: 2200 });
    await s.hold(2400);
    await s.click(page.getByRole("tab", { name: "Sans réponse" }), { after: 1600 });
    await s.click(page.getByRole("tab", { name: "Litiges partagés" }), { after: 1800 });
    await s.click(page.getByRole("tab", { name: "Récents" }), { after: 1400 });
    const card = page
      .getByTestId("post-card")
      .filter({ hasText: post.title.slice(0, 30) })
      .first();
    if (!(await s.scrollUntil(card))) throw new Error("the post is not in the feed");
    await s.reveal(card);
    await s.hold(1500);
    await s.click(card.locator('a[href*="/posts/"]').first(), { after: 800 });
    await page.getByTestId("post").waitFor({ state: "visible", timeout: 30000 });
    await s.settled(1200);
    await s.hold(3200);
    await s.scroll(420, { at: { x: 720, y: 560 } });
    await s.hold(3200);
    await s.scroll(480);
    await s.hold(3000);

    await s.card(
      "Now: an accusation is refused",
      "Posts speak about facts and questions. A problem with a shop is a claim, with evidence.",
      2800,
    );
    await s.switchTo("buyer_karim");
    await s.goto("/home?feed=community", { settle: 2200 });
    const composer = page.getByTestId("composer");
    await composer.waitFor({ state: "visible", timeout: 20000 });
    await page.getByTestId("post-card").first().waitFor({ state: "visible", timeout: 20000 });
    await s.hold(1500);
    await s.type(composer.getByLabel("Titre"), "Page electro.bizerte.demo", { delay: 55 });
    const details = composer.getByLabel("Détails", { exact: true });
    await s.type(details, "Page electro.bizerte.demo na9ab, khallast w ma jani chay", {
      delay: 55,
    });
    await composer.getByTestId("text-check").waitFor({ state: "visible", timeout: 15000 });
    await s.hold(4200);
    await s.click(details, { after: 200 });
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("Appelez-moi au 22 123 456 pour commander", { delay: 55 });
    await s.hold(4200);
  },
};

await runIfMain(import.meta.url, scene);
