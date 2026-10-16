/**
 * The guide "Premiers pas" on the phone (docs/contracts/guide.md section 3), in the browser build:
 * from the Profil hub's "Guide de démarrage", the welcome, then two steps on their own screens
 * (Vérifier's box, then the home's public disputes, each lit with the card docked under it), then
 * "Quitter" › "Reprendre plus tard". The state lives on the account: the spec sets it through
 * `PUT /me/guide` first (back to the start, and not opening by itself), and reads where it stopped
 * with `GET /me/guide` at the end (the step the website would resume).
 *
 *   APP_URL=http://localhost:8082 API_ORIGIN=http://127.0.0.1:8002 pnpm e2e guide.spec.ts
 */
import { API, authOf, expectNoLabelsIn, requireDevTools, signInAs } from "./helpers";
import { expect, test, type APIRequestContext } from "./pw";

/** A buyer the other specs leave alone (its guide is this spec's). */
const PERSONA = process.env.GUIDE_PERSONA ?? "buyer_karim";

async function putGuide(
  request: APIRequestContext,
  headers: Record<string, string>,
  action: string,
): Promise<void> {
  const res = await request.put(`${API}/api/v1/me/guide`, { headers, data: { action } });
  expect(res.status(), `PUT /me/guide ${action}: ${await res.text()}`).toBe(200);
}

test.beforeEach(async ({ request }) => {
  await requireDevTools(request);
});

test("opens from Profil, lights two steps on their screens, then keeps it for later", async ({
  page,
  request,
}) => {
  // the essentials from the start, nothing done, and the guide not opening by itself
  const headers = await authOf(request, PERSONA);
  await putGuide(request, headers, "restart");
  await putGuide(request, headers, "dismiss");

  await signInAs(page, PERSONA);
  await page.goto("/profile");
  await page.getByTestId("menu-guide").click();

  // the welcome: the essentials as a numbered list, "Commencer"
  const welcome = page.getByTestId("guide-welcome");
  await expect(welcome).toBeVisible();
  await expect(welcome).toContainText("L'ESSENTIEL · 6 ÉTAPES · 3 MIN");
  await expect(welcome.getByTestId("guide-step-list")).toContainText("Vérifier avant de payer");
  // the guide's own words: facts, never labels (the screens under it have their own specs)
  await expectNoLabelsIn(welcome);
  await welcome.getByTestId("guide-start").click();

  // step 1: Vérifier's box, on its screen
  await expect(page).toHaveURL(/\/check$/);
  await expect(page.getByTestId("guide-phase-shown")).toBeAttached();
  const card = page.getByTestId("guide-popover");
  await expect(card.getByTestId("guide-title")).toHaveText("Vérifier avant de payer");
  await expect(card.getByTestId("guide-kicker")).toHaveText(/1 \/ 6/);
  await expect(card.getByTestId("guide-back")).toHaveCount(0);
  // the card sits under the lit part, never over it
  await expect
    .poll(async () => {
      const ring = await page.getByTestId("guide-ring").boundingBox();
      const box = await card.boundingBox();
      return !!ring && !!box && ring.height > 20 && ring.y + ring.height <= box.y + 1;
    }, "the lit part above the card")
    .toBe(true);

  // step 2: the home's public disputes (another screen)
  await card.getByTestId("guide-next").click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(card.getByTestId("guide-title")).toHaveText("Les litiges publics");
  await expect(page.getByTestId("guide-phase-shown")).toBeAttached();
  await expect(card.getByTestId("guide-back")).toBeVisible();
  await expectNoLabelsIn(card);

  // "Quitter" asks first; "Reprendre plus tard" closes it
  await card.getByTestId("guide-quit").click();
  await expect(page.getByTestId("guide-quit-question")).toContainText("Quitter le guide ?");
  await page.getByTestId("guide-quit-later").click();
  await expect(page.getByTestId("guide-tour")).toHaveCount(0);

  // the account remembers where it stopped (the website resumes there)
  await expect
    .poll(async () => {
      const res = await request.get(`${API}/api/v1/me/guide`, { headers });
      const g = (await res.json()) as {
        status: string;
        chapter: string | null;
        step: string | null;
      };
      return `${g.status} ${g.chapter} ${g.step}`;
    })
    .toBe("later essentials feed");
});
