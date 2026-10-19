import { API, authOf, demo, phoneOf, requireDevTools, signInAs } from "./helpers";
import { expect, test, type APIRequestContext, type Page } from "./pw";

const A = demo.personas.buyer2;
const B = demo.personas.store;

type Headers = Record<string, string>;

async function todoCount(request: APIRequestContext, headers: Headers): Promise<number | null> {
  const res = await request.get(`${API}/api/v1/me/todo`, { headers });
  expect(res.ok()).toBe(true);
  const todo = (await res.json()) as { counts: { all: number }; items: unknown[]; info: unknown[] };
  return todo.items.length === 0 && todo.info.length === 0 ? null : todo.counts.all;
}

async function forYou(request: APIRequestContext, headers: Headers): Promise<string[]> {
  const res = await request.get(`${API}/api/v1/public/disputes?tab=latest&sort=for_you&limit=12`, {
    headers,
  });
  expect(res.ok()).toBe(true);
  const { items } = (await res.json()) as { items: { case_number: string }[] };
  return items.slice(0, 3).map((i) => i.case_number);
}

async function personaLabel(request: APIRequestContext, key: string): Promise<string> {
  const res = await request.get(`${API}/api/v1/dev/personas`);
  const personas = (await res.json()) as { key: string; label: string }[];
  const found = personas.find((p) => p.key === key);
  expect(found, `persona ${key}`).toBeDefined();
  return found!.label;
}

async function expectHomeOf(page: Page, request: APIRequestContext, headers: Headers) {
  await expect(page.getByTestId("home-screen")).toBeVisible();
  const count = await todoCount(request, headers);
  const avous = page.getByTestId("avous");
  if (count === null) await expect(avous).toHaveCount(0);
  else await expect(avous).toContainText(`À VOUS · ${count}`);

  await expect(page.getByTestId("feed-card").first()).toBeVisible();
  await expect
    .poll(async () => {
      const labels = await page
        .getByTestId("feed-card")
        .evaluateAll((els) => els.slice(0, 3).map((e) => e.getAttribute("aria-label") ?? ""));
      const shown = labels.map((l) => l.replace(/^Litige /, ""));
      return shown.join(" ") === (await forYou(request, headers)).join(" ");
    }, "'Pour vous' is in this account's order")
    .toBe(true);
}

async function accounts(request: APIRequestContext) {
  const [a, b] = await Promise.all([authOf(request, A), authOf(request, B)]);
  const [countA, countB, feedA, feedB] = await Promise.all([
    todoCount(request, a),
    todoCount(request, b),
    forYou(request, a),
    forYou(request, b),
  ]);
  expect(countA, "the two demo accounts must have a different 'À vous'").not.toBe(countB);
  expect(feedA, "the two demo accounts must have a different 'Pour vous'").not.toEqual(feedB);
  return { a, b };
}

test("Comptes de démo: Accueil, open as one account, shows the next account's things", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const { a, b } = await accounts(request);
  const labelB = await personaLabel(request, B);

  await signInAs(page, A);
  await page.goto("/home");
  await expectHomeOf(page, request, a);

  await page.getByTestId("tab-profile").click();
  const row = page.getByTestId(`persona-${B}`);
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByText(`Connecté en tant que ${labelB}`)).toBeVisible();
  await expect(page.getByTestId(`persona-${B}`)).toContainText("✓");

  await page.getByTestId("tab-home").click();
  await expectHomeOf(page, request, b);
});

test("signing out, then in as someone else: Accueil follows the new account", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const { a, b } = await accounts(request);

  await signInAs(page, A);
  await page.goto("/home");
  await expectHomeOf(page, request, a);

  await page.getByTestId("tab-profile").click();
  await page.getByTestId("sign-out").click();
  await expect(page.getByTestId("sign-out")).toHaveCount(0);
  await page.getByTestId("tab-home").click();
  await expect(page.getByTestId("home-sign-in")).toBeVisible();
  await expect(page.getByTestId("avous")).toHaveCount(0);
  await expect(
    page.getByTestId("feed-tabs").getByRole("button", { name: "Pour vous" }),
  ).toHaveCount(0);

  await page.getByTestId("home-sign-in").click();
  await expect(page.getByTestId("signin-screen")).toBeVisible();
  await page.getByTestId("signin-identifier").fill(phoneOf(B));
  await page.getByTestId("signin-password").fill(demo.password);
  await page.getByTestId("signin-submit").click();
  await expect(page.getByTestId("signin-done")).toBeVisible();
  await expect(page).toHaveURL(/\/home$/);
  await expectHomeOf(page, request, b);
});
