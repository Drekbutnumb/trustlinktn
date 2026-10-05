/**
 * One community post (docs/design/post-desktop.dc.html, build map COM-3 / COM-6), against the real
 * backend and the demo seed: public to read, an account to reply. Words are the app's French messages.
 */
import type { APIRequestContext } from "@playwright/test";

import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

/** The demo question about Chic Store in "ask before you buy" (it has an accepted answer). */
async function questionId(request: APIRequestContext): Promise<string> {
  const res = await request.get("/api/v1/feed?tab=latest&community=ask-before-you-buy");
  expect(res.ok()).toBe(true);
  const page = (await res.json()) as { items: { id: string; kind: string; title: string }[] };
  const post = page.items.find((p) => p.kind === "question" && p.title.includes("Chic Store"));
  expect(post, "the demo question about Chic Store").toBeTruthy();
  return post!.id;
}

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a guest reads a post: the question, its accepted answer, what counts", async ({
  page,
  request,
}) => {
  const id = await questionId(request);
  await page.goto(`/posts/${id}`);
  const post = page.getByTestId("post");
  await expect(post).toBeVisible();
  await expect(post.getByTestId("post-badge")).toHaveText("Réponse acceptée");
  await expect(page.getByTestId("comment").first()).toBeVisible();
  await expect(page.getByText("Réponse acceptée").nth(1)).toBeVisible();
  await expect(page.getByText("Connectez-vous pour répondre.")).toBeVisible();
  const text = (await page.getByTestId("comments").innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|voleur/);
  await page.getByRole("button", { name: "Les plus récentes" }).click();
  await expect(page.getByTestId("comment").first()).toBeVisible();
});

test("a signed-in member replies and the reply shows at once", async ({ page, request }) => {
  await requireDevTools(request);
  const id = await questionId(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto(`/posts/${id}`);
  const composer = page.getByTestId("composer").first();
  await expect(composer).toBeVisible();
  const words = `Merci, j'ai commandé la semaine dernière, livré en 48 h (${Date.now() % 100000}).`;
  await composer.getByRole("textbox").fill(words);
  await composer.getByRole("button", { name: "Répondre" }).click();
  await expect(page.getByText(words)).toBeVisible();
});
