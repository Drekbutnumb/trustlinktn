// Scene 2: a public dispute read without an account (demo-script step 19 and 20 signed out).
// Reads at run time: GET /public/disputes -> the Mode Sfax dispute with a moderator's outcome (cheat sheet "Step 19").
import { runIfMain } from "./lib.mjs";

async function findCase() {
  const res = await fetch(
    `${process.env.DEMO_BASE_URL ?? "http://127.0.0.1:3100"}/api/v1/public/disputes`,
    {
      headers: { "X-Client-Type": "web" },
    },
  );
  const list = (await res.json()).items;
  const hit =
    list.find(
      (d) =>
        d.public_state === "verified" &&
        d.respondent.name === "Mode Sfax" &&
        d.outcome?.set_by === "moderator",
    ) ?? list.find((d) => d.public_state === "verified" && d.respondent.name === "Mode Sfax");
  if (!hit) throw new Error("no verified Mode Sfax dispute in /public/disputes");
  return hit.case_number;
}

export const scene = {
  num: 2,
  slug: "public-dispute",
  title: "A public dispute, read without an account",
  line: "Names, numbers and addresses are hidden. The store's answer sits next to the claim.",
  async run(s) {
    const { page } = s;
    const caseNumber = await findCase();
    await s.goto("/home", { settle: 1500 });
    await s.hold(2500);
    // The three public states, in the column on the right.
    await s.hover(page.getByText("Revue finale").first(), { hold: 1500 });
    await s.hover(page.getByText("Vérifié par un modérateur").first(), { hold: 1500 });
    await s.click(page.getByText("Vérifié par un modérateur").first(), { after: 1500 });
    const card = page.locator("article", { hasText: caseNumber }).first();
    try {
      await s.scroll(300, { at: { x: 680, y: 560 } });
      if (!(await s.scrollUntil(card))) throw new Error("card not in the feed");
      await s.reveal(card);
      await s.hold(1800);
      await s.click(card.getByRole("link", { name: /Ouvrir/ }), { after: 600 });
    } catch {
      await s.goto(`/disputes/${caseNumber}`);
    }
    await page
      .getByText("Taille différente de la commande")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.settled(900);
    await s.hold(3200);
    await s.scroll(300, { at: { x: 850, y: 520 } });
    await s.hold(2400);
    // A proof: the masked copy only.
    await s.click(page.getByText("Photo de l'article").first(), { after: 1800 });
    await s.hold(1800);
    await s.press("Escape", { after: 800 });
    await s.scroll(520);
    await s.hold(3500);
    await s.scroll(420);
    await s.hold(3800);
    await s.scroll(520);
    await s.hold(3000);
  },
};

await runIfMain(import.meta.url, scene);
