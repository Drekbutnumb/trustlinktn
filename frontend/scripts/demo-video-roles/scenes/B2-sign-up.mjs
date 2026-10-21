import { defineScene, runIfMain } from "../roles-lib.mjs";

export const scene = defineScene({
  id: "B2",
  slug: "sign-up",
  title: "Sign up",
  target: 22,
  persona: null,
  changesData: true,
  async run(s) {
    const page = s.page;
    const buyer = await s.freshIdentity("buyer");
    await s.signUpPhone(buyer);
    await s.fillProfile(buyer, {
      onAvailable: () =>
        s.label(
          "An account in one minute",
          "A Tunisian number, SMS-confirmed before the account exists; name and e-mail stay private.",
        ),
    });
    await s.hold(1000);
    await s.click(page.getByRole("button", { name: "Créer mon compte" }), { after: 200 });
    const welcome = page.getByRole("heading", { name: new RegExp(`Bienvenue, @${buyer.nickname}`) });
    await welcome.waitFor({ state: "visible", timeout: 20000 });
    await s.settled(300);
    await s.hold(3200);
  },
});

await runIfMain(import.meta.url, scene);
