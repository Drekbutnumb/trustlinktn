import { BASE, defineScene, runIfMain } from "../roles-lib.mjs";

const NAMES = [
  "Atelier Zitouna Sfax",
  "Dar Ennakhla Gafsa",
  "Maison Henna Kebili",
  "Boutique Mimosa Tozeur",
  "Atelier Jasmin Kairouan",
  "Comptoir Olivier Beja",
];

async function slugTaken(name) {
  const slug = name
    .normalize("NFKD")
    .replace(/[^\x00-\x7f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  try {
    const res = await fetch(`${BASE}/api/v1/public/stores/${slug}`);
    return res.status !== 404;
  } catch {
    return false;
  }
}

async function freeStoreName() {
  if (process.env.DEMO_STORE_NAME) return process.env.DEMO_STORE_NAME;
  for (const name of NAMES) if (!(await slugTaken(name))) return name;
  return `Atelier ${Date.now().toString(36).slice(-5)}`;
}

export const scene = defineScene({
  id: "S1",
  slug: "store-signup-verify",
  title: "Sign up as a store and get verified",
  target: 40,
  persona: null,
  changesData: true,
  async run(s) {
    const p = s.page;
    const storeName = await freeStoreName();
    const identity = await s.freshIdentity("store", { storeName });

    await s.signUpPhone(identity);

    await s.click(
      p.getByRole("radiogroup", { name: "Vous êtes" }).getByRole("radio", { name: /Boutique/ }),
    );
    const question = p.getByRole("radiogroup", {
      name: "Votre boutique a-t-elle déjà une page ailleurs ?",
    });
    s.label(
      "Two kinds of store",
      "A page elsewhere: a code in its bio. A store born here: its confirmed e-mail.",
    );
    await s.click(question.getByRole("radio", { name: /Non, elle commence ici/ }));
    await s.type(p.getByLabel("Nom de votre boutique"), identity.storeName);
    await p
      .getByText(/Bon nom pour l'instant/)
      .first()
      .waitFor({ state: "visible", timeout: 8000 });
    await s.hold(1200);
    await s.fillProfile(identity);

    await s.click(p.getByRole("button", { name: "Créer mon compte" }));
    await p.getByRole("heading", { name: "Confirmez votre e-mail" }).waitFor({
      state: "visible",
      timeout: 20000,
    });
    await s.closeGuide(identity);
    s.label(
      "Until verified, a buyer's rights",
      "A store account can buy, not sell, until its ownership is proved.",
    );
    await s.hold(2500);

    s.remember("freshStore", {
      email: identity.email,
      password: identity.password,
      nickname: identity.nickname,
      digits: identity.digits,
      storeName: identity.storeName,
    });

    await s.click(p.getByRole("link", { name: "Plus tard" }));
    const hero = p.getByTestId("setup-hero");
    await hero.waitFor({ state: "visible", timeout: 20000 });
    await s.hold(1000);
    await s.click(hero.getByRole("button", { name: "Vérifier ma boutique" }));
    const dialog = p.getByRole("dialog", { name: "Vérifier votre boutique" });
    await dialog.waitFor({ state: "visible", timeout: 10000 });
    const code = await s.emailCode(identity.email);
    await s.hold(1500);
    await s.type(dialog.getByRole("textbox", { name: "Chiffre 1 sur 6" }), code, { delay: 60 });
    await dialog
      .getByText(`${identity.storeName} est vérifiée sur TrustLinkTN.`)
      .waitFor({ state: "visible", timeout: 15000 });
    s.label(
      "Vérifiée sur TrustLinkTN",
      "Confirmed number plus confirmed e-mail: the tag says where the proof comes from.",
    );
    await s.hold(3000);
    await s.click(dialog.getByRole("button", { name: "Passer à la mise en route" }));
    await p.getByText("DÉVERROUILLÉ").waitFor({ state: "visible", timeout: 10000 });
    await s.hold(1800);
  },
});

await runIfMain(import.meta.url, scene);
