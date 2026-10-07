/**
 * "Modération › Boutiques" and "Modération › Recours", against the real backend and the demo seed.
 * Other specs share the database: every test reads what the page lists instead of expecting one
 * exact item. The only real decision is taken on a verification the test makes itself (an invented
 * Instagram page, its bio screenshot sent through the API by `buyer_mehdi`), so it can run again and
 * again; the seeded verifications, top tiers and appeals only open their dialogs, which are
 * cancelled. Words are the app's French messages.
 */
import type { APIRequestContext } from "@playwright/test";

import {
  API_ORIGIN,
  demo,
  expect,
  expectNoLabels,
  requireBackend,
  requireDevTools,
  signInAs,
  test,
} from "./fixtures";

test.beforeEach(({ backend }, testInfo) => {
  test.skip(
    testInfo.project.name === "phone",
    "moderator pages: desktop first, phone version later",
  );
  requireBackend(backend);
});

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** The persona who asks for the verifications this spec makes (a buyer: any account may ask). */
const REQUESTER = "buyer_mehdi";

/**
 * A store verification of this run, waiting for a moderator: a new invented Instagram page, the
 * screenshot of its bio sent as the user would (start, upload, complete, hand over).
 */
async function ownVerification(
  request: APIRequestContext,
): Promise<{ id: string; handle: string; code: string }> {
  const login = await request.post(`${API_ORIGIN}/api/v1/dev/login-as`, {
    data: { key: REQUESTER },
  });
  expect(login.status(), await login.text()).toBe(200);
  const { access_token } = (await login.json()) as { access_token: string };
  const headers = { Authorization: `Bearer ${access_token}` };
  const handle = `e2e.verif.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  const start = await request.post(`${API_ORIGIN}/api/v1/stores/ownership`, {
    headers,
    data: { url: `https://www.instagram.com/${handle}` },
  });
  expect(start.status(), await start.text()).toBe(201);
  const { challenge } = (await start.json()) as { challenge: { id: string; code: string } };

  const upload = await request.post(`${API_ORIGIN}/api/v1/evidence/uploads`, {
    headers,
    data: { kind: "profile_screenshot", mime: "image/png", size_bytes: PNG_1X1.length },
  });
  expect(upload.status(), await upload.text()).toBe(200);
  const ticket = (await upload.json()) as {
    evidence: { id: string };
    upload_url: string;
    method: string;
    headers: Record<string, string>;
  };
  const put = await request.fetch(ticket.upload_url, {
    method: ticket.method,
    headers: ticket.headers,
    data: PNG_1X1,
  });
  expect(put.ok(), `PUT the screenshot: ${put.status()}`).toBe(true);
  const done = await request.post(
    `${API_ORIGIN}/api/v1/evidence/${ticket.evidence.id}/complete`,
    { headers },
  );
  expect(done.status(), await done.text()).toBe(200);

  const sent = await request.post(
    `${API_ORIGIN}/api/v1/stores/ownership/${challenge.id}/screenshot`,
    { headers, data: { evidence_id: ticket.evidence.id } },
  );
  expect(sent.status(), await sent.text()).toBe(200);
  return { id: challenge.id, handle, code: challenge.code };
}

test.describe("Boutiques", () => {
  test("the ownership queue opens the oldest verification with its code and screenshot", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/stores");
    await expect(page.getByTestId("mod-tab-stores")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("mod-sub-ownership")).toHaveAttribute("aria-pressed", "true");
    const first = page.getByTestId("queue-row").first();
    await expect(first).toBeVisible();
    // the first row (the oldest) is the case opened beside the list
    const handle = (await first.locator("strong").first().innerText()).trim();
    expect(handle).toMatch(/^@/);
    const kase = page.getByTestId("ownership-case");
    await expect(kase.getByTestId("ownership-handle")).toHaveText(handle);
    await expect(kase.getByTestId("ownership-code")).toContainText("TL-");
    await expect(kase.getByTestId("ownership-open-store")).toContainText("Ouvrir la page");
    await expect(kase.getByTestId("original-image")).toBeVisible();
    await expect(kase.getByTestId("requester")).toContainText("Ouvrir le compte");
    await expect(page.getByTestId("shortcuts")).toContainText("approuver");
    await expectNoLabels(page);
  });

  test("a link to one verification opens it again beside the list", async ({ page, request }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/stores");
    const row = page.getByTestId("queue-row").last();
    await row.click();
    await expect(page).toHaveURL(/\/moderation\/stores\?id=/);
    const id = new URL(page.url()).searchParams.get("id")!;
    const handle = await page.getByTestId("ownership-handle").innerText();
    await page.goto(`/moderation/stores/${id}`);
    await expect(page).toHaveURL(new RegExp(`/moderation/stores\\?id=${id}`));
    await expect(page.getByTestId("ownership-handle")).toHaveText(handle);
  });

  test("a decision needs a written reason; approving also needs the box ticked", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/stores");
    await expect(page.getByTestId("ownership-case")).toBeVisible();

    // Refuse (key R): nothing written, then too short, then a ready reason with the code in it.
    await page.keyboard.press("r");
    const dialog = page.getByTestId("ownership-dialog");
    await expect(dialog).toBeVisible();
    const confirm = dialog.getByTestId("decision-confirm");
    await expect(confirm).toBeDisabled();
    await dialog.getByTestId("decision-reason").fill("abc");
    await expect(dialog).toContainText("Au moins 5 caractères");
    await expect(confirm).toBeDisabled();
    await dialog.getByTestId("ready-reason-codeMissing").click();
    await expect(dialog.getByTestId("decision-reason")).toHaveValue(/TL-/);
    await expect(confirm).toBeEnabled();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();

    // Approve: a reason is not enough, the moderator ticks "I saw the code on the page".
    const approve = page.getByTestId("ownership-approve");
    test.skip(await approve.isDisabled(), "the first store is verified by another account");
    await approve.click();
    await dialog.getByTestId("ready-reason-codeVisible").click();
    await expect(confirm).toBeDisabled();
    await dialog.getByTestId("decision-check").check();
    await expect(confirm).toBeEnabled();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("queue-row")).not.toHaveCount(0);
  });

  test("refusing a verification sends it out of the queue (a verification of this run)", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    const own = await ownVerification(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto(`/moderation/stores/${own.id}`);
    await expect(page).toHaveURL(new RegExp(`\\?id=${own.id}`));
    const kase = page.getByTestId("ownership-case");
    await expect(kase.getByTestId("ownership-handle")).toHaveText(`@${own.handle}`);
    await expect(kase.getByTestId("ownership-code")).toHaveText(own.code);

    await kase.getByTestId("ownership-reject").click();
    const dialog = page.getByTestId("ownership-dialog");
    await expect(dialog.getByTestId("decision-effect")).toBeVisible();
    await dialog.getByTestId("ready-reason-unreadable").click();
    await dialog.getByTestId("decision-confirm").click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(`@${own.handle}`).first()).toBeHidden();
    await expect(page.getByTestId("queue-list")).not.toContainText(own.handle);

    // Its link now says it left the queue.
    await page.goto(`/moderation/stores/${own.id}`);
    await expect(page.getByTestId("case-gone")).toBeVisible();
  });

  test("the parts: tiers to confirm with the claim score box, page snapshots", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/stores");
    await page.getByTestId("mod-sub-tiers").click();
    await expect(page).toHaveURL(/part=tiers/);
    await expect(page.getByTestId("score-lookup")).toBeVisible();
    await expect(page.getByTestId("tiers")).toBeVisible();
    await page.getByTestId("score-lookup-input").fill("pas un identifiant");
    await expect(page.getByTestId("score-lookup")).toContainText("(UUID)");
    await page.getByTestId("score-lookup-input").fill("");

    const rows = page.getByTestId("queue-row");
    if ((await rows.count()) > 0) {
      const kase = page.getByTestId("tier-case");
      await expect(kase.getByTestId("tier-transition")).toBeVisible();
      await expect(kase.getByTestId("tier-rules")).toBeVisible();
      await expect(kase).toContainText("La cible");
      await expect(kase.getByTestId("tier-open-claim")).toBeVisible();
      const confirm = kase.getByTestId("tier-confirm");
      if (await confirm.isEnabled()) {
        await confirm.click();
        const dialog = page.getByTestId("tier-dialog");
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "Annuler" }).click();
        await expect(dialog).toBeHidden();
      }
    }

    await page.getByTestId("mod-sub-snapshots").click();
    await expect(page).toHaveURL(/part=snapshots/);
    await expect(page.getByTestId("snapshot-take")).toBeVisible();
    await expect(page.getByTestId("snapshots-empty")).toBeVisible();
    await page.getByTestId("snapshot-take-input").fill("une boutique");
    await expect(page.getByTestId("snapshot-take-invalid")).toContainText("lien complet");
    await expect(page.getByTestId("snapshot-take-go")).toBeDisabled();
  });
});

test.describe("Recours", () => {
  test("the appeal and the appealed decision side by side, with the claim's files", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, "moderator2");
    await page.goto("/moderation/appeals");
    await expect(page.getByTestId("mod-tab-appeals")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("queue-row").first()).toBeVisible();
    const kase = page.getByTestId("appeal-case");
    await expect(kase.getByTestId("appeal-text")).not.toBeEmpty();
    await expect(kase.getByTestId("appeal-decision")).toBeVisible();
    await expect(kase.getByTestId("appellant")).toBeVisible();
    await expectNoLabels(page);

    // The seeded appeal of the Mode Sfax claim, when it is still open, shows the claim's files.
    const modeSfax = page.getByTestId("queue-row").filter({ hasText: "vidéo d'ouverture" });
    if ((await modeSfax.count()) > 0) {
      await modeSfax.first().click();
      await expect(kase.getByTestId("appeal-text")).toContainText("vidéo d'ouverture");
      await expect(kase.getByTestId("appeal-decision")).toContainText("taille L");
      await expect(kase.getByTestId("appeal-evidence").first()).toBeVisible();
    }
  });

  test("keeping or changing a decision needs a written reason (then is cancelled)", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, "moderator2");
    await page.goto("/moderation/appeals");
    await expect(page.getByTestId("appeal-case")).toBeVisible();

    await page.keyboard.press("u");
    const dialog = page.getByTestId("appeal-dialog");
    await expect(dialog).toBeVisible();
    const confirm = dialog.getByTestId("decision-confirm");
    await expect(confirm).toBeDisabled();
    await dialog.getByTestId("decision-reason").fill("Pas assez");
    await expect(dialog).toContainText("Au moins 10 caractères");
    await expect(confirm).toBeDisabled();
    await dialog.getByTestId("ready-reason-factsStand").click();
    await expect(confirm).toBeEnabled();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();

    const overturn = page.getByTestId("appeal-overturn");
    if (await overturn.isEnabled()) {
      await overturn.click();
      await expect(dialog).toBeVisible();
      await expect(confirm).toBeDisabled();
      await dialog.getByRole("button", { name: "Annuler" }).click();
      await expect(dialog).toBeHidden();
    }
  });

  test("a link to one appeal opens it beside the list", async ({ page, request }) => {
    await requireDevTools(request);
    await signInAs(page, "moderator2");
    await page.goto("/moderation/appeals");
    await page.getByTestId("queue-row").first().click();
    await expect(page).toHaveURL(/\/moderation\/appeals\?id=/);
    const id = new URL(page.url()).searchParams.get("id")!;
    const text = await page.getByTestId("appeal-text").innerText();
    await page.goto(`/moderation/appeals/${id}`);
    await expect(page).toHaveURL(new RegExp(`/moderation/appeals\\?id=${id}`));
    await expect(page.getByTestId("appeal-text")).toHaveText(text);
  });

  test("the moderator who took the decision never sees its appeal", async ({ page, request }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/appeals");
    await expect(
      page.getByTestId("queue-empty").or(page.getByTestId("queue-row").first()),
    ).toBeVisible();
    await expect(page.getByTestId("queue-list")).not.toContainText("vidéo d'ouverture");
  });
});
