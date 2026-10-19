import { demo, phoneOf, requireDevTools } from "./helpers";
import { expect, test, type Page } from "./pw";

const spaced = (digits: string) => `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;

async function signOutFromProfil(page: Page) {
  await page.getByTestId("tab-profile").click();
  await expect(page.getByTestId("profile-tab")).toBeVisible();
  await page.getByTestId("sign-out").click();
  await expect(page.getByTestId("sign-out")).toHaveCount(0);
  await expect(
    page.getByTestId("profile-tab").getByText("Se connecter", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("tab-claim")).toHaveCount(0);
}

test("a wrong password gets the neutral message; the right one signs in; Profil signs out", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await page.goto("/sign-in");
  await expect(page.getByTestId("signin-screen")).toBeVisible();
  await expect(page.getByTestId("method-password")).toHaveAttribute("aria-selected", "true");

  const submit = page.getByTestId("signin-submit");
  await page.getByTestId("signin-identifier").fill(spaced(phoneOf(demo.personas.buyer)));
  await expect(page.getByTestId("ident-kind")).toBeVisible();
  await page.getByTestId("signin-password").fill("Pas-le-bon-2026");
  await submit.click();
  const error = page.getByTestId("signin-error");
  await expect(error).toContainText("Identifiant ou mot de passe incorrect.");
  await expect(error).toContainText("on ne précise pas lequel des deux");
  await expect(page.getByTestId("signin-password")).toHaveValue("");

  await page.getByTestId("signin-password").fill(demo.password);
  await expect(error).toHaveCount(0);
  await submit.click();
  const done = page.getByTestId("signin-done");
  await expect(done).toContainText("Bon retour, @amira.");
  await expect(page.getByTestId("signin-via")).toHaveText("connecté par mot de passe");
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("tab-claim")).toBeVisible();

  await page.getByTestId("tab-profile").click();
  await expect(page.getByTestId("profile-tab")).toContainText("@amira");
  await signOutFromProfil(page);
});

test("an SMS code read from the dev help signs in", async ({ page, request }) => {
  await requireDevTools(request);
  await page.goto("/sign-in");
  await page.getByTestId("method-sms").click();
  await expect(page.getByTestId("sms-tab")).toBeVisible();

  const candidates = ["ines", "mehdi", "karim", "salma"];
  let nickname: string | null = null;
  let digits = "";
  for (const nick of candidates) {
    digits = phoneOf(`buyer_${nick}`);
    const phone = page.getByTestId("sms-phone");
    await phone.fill("");
    await phone.pressSequentially(digits);
    await page.getByTestId("sms-send").click();
    const sent = page.getByTestId("code-input");
    const refused = page.getByTestId("signin-error");
    await expect(sent.or(refused).first()).toBeVisible();
    if (await sent.isVisible()) {
      nickname = nick;
      break;
    }
  }
  expect(nickname, "every demo number used up its SMS codes for now").not.toBeNull();
  await expect(page.getByTestId("sms-tab")).toContainText("Code envoyé au");

  const help = page.getByTestId("demo-help");
  await expect(help.getByTestId("demo-sms")).toBeVisible();
  await expect(help.getByTestId("demo-sms")).toContainText(spaced(digits));
  await expect(help.getByTestId("demo-sms")).toContainText(/\d{6}/);
  await help.getByTestId("demo-fill").click();

  await expect(page.getByTestId("signin-done")).toContainText(`Bon retour, @${nickname}.`);
  await expect(page.getByTestId("signin-via")).toHaveText("connecté par code SMS");
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId("tab-profile").click();
  await expect(page.getByTestId("profile-tab")).toContainText(`@${nickname}`);
  await signOutFromProfil(page);
});
