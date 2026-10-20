import { API, authOf, expectNoLabelsIn, requireDevTools, signInAs } from "./helpers";
import { expect, test, type APIRequestContext, type Locator } from "./pw";

const PERSONA = process.env.GUIDE_PERSONA ?? "buyer_karim";

async function stopsMoving(locator: Locator): Promise<void> {
  let last = "";
  await expect
    .poll(
      async () => {
        const box = await locator.boundingBox();
        const now = box ? [box.x, box.y, box.width, box.height].map(Math.round).join(",") : "";
        const same = now !== "" && now === last;
        last = now;
        return same;
      },
      { intervals: [300], timeout: 10_000 },
    )
    .toBe(true);
}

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
  const headers = await authOf(request, PERSONA);
  await putGuide(request, headers, "restart");
  await putGuide(request, headers, "dismiss");

  await signInAs(page, PERSONA);
  await page.goto("/profile");
  await page.getByTestId("menu-guide").click();

  const welcome = page.getByTestId("guide-welcome");
  await expect(welcome).toBeVisible();
  await expect(welcome).toContainText("L'ESSENTIEL · 6 ÉTAPES · 3 MIN");
  await expect(welcome.getByTestId("guide-step-list")).toContainText("Vérifier avant de payer");
  await expectNoLabelsIn(welcome);
  await welcome.getByTestId("guide-start").click();

  await expect(page).toHaveURL(/\/check$/);
  await expect(page.getByTestId("guide-phase-shown")).toBeAttached();
  const card = page.getByTestId("guide-popover");
  await expect(card.getByTestId("guide-title")).toHaveText("Vérifier avant de payer");
  await expect(card.getByTestId("guide-kicker")).toHaveText(/1 \/ 6/);
  await expect(card.getByTestId("guide-back")).toHaveCount(0);
  await expect
    .poll(async () => {
      const ring = await page.getByTestId("guide-ring").boundingBox();
      const box = await card.boundingBox();
      return !!ring && !!box && ring.height > 20 && ring.y + ring.height <= box.y + 1;
    }, "the lit part above the card")
    .toBe(true);

  await card.getByTestId("guide-next").click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(card.getByTestId("guide-title")).toHaveText("Les litiges publics");
  await expect(page.getByTestId("guide-phase-shown")).toBeAttached();
  await expect(card.getByTestId("guide-back")).toBeVisible();
  await expectNoLabelsIn(card);
  await stopsMoving(card);

  await card.getByTestId("guide-quit").click();
  await expect(page.getByTestId("guide-quit-question")).toContainText("Quitter le guide ?");
  await page.getByTestId("guide-quit-later").click();
  await expect(page.getByTestId("guide-tour")).toHaveCount(0);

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
