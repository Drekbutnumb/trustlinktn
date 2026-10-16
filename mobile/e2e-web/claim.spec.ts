/**
 * Réclamer (the website's claim window, claim-desktop drawing) on the phone: one step per screen (qui,
 * ce qui s'est passé, les preuves, avant d'envoyer). A signed-in buyer names a demo store by its link,
 * tells what happened, and the review lists what is missing: without a photo or a screenshot the claim
 * cannot go ("Au moins une photo ou une capture"). A screenshot from the gallery (the browser build's
 * file input) ticks the rule and opens "Envoyer".
 *
 * It is NOT sent: a claim is immutable and the claimant cannot delete it (hard rule), so sending is
 * not reversible on the shared demo database. The draft the flow keeps on the account while writing
 * is deleted at the end (Mes litiges › Brouillons does the same with "Supprimer").
 */
import { API, authOf, demo, expectNoLabelsIn, requireDevTools, signInAs } from "./helpers";
import { expect, test, type APIRequestContext } from "./pw";

/** A real (tiny) PNG: a screenshot as far as the upload is concerned. */
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const BUYER = "buyer_karim";
const MARK = "e2e-app";

/** Deletes the drafts of these runs (their title carries the mark; an interrupted run's too). */
async function deleteDrafts(request: APIRequestContext, mark = MARK) {
  const headers = await authOf(request, BUYER);
  const list = await request.get(`${API}/api/v1/me/claim-drafts`, { headers });
  const drafts = (await list.json()) as { id: string; data?: { title?: string } }[];
  for (const d of drafts.filter((x) => JSON.stringify(x).includes(mark))) {
    await request.delete(`${API}/api/v1/me/claim-drafts/${d.id}`, { headers });
  }
}

test("a buyer goes through Réclamer up to the review; a photo is needed to send", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const mark = `${MARK} ${Date.now().toString(36)}`;
  await signInAs(page, BUYER);
  try {
    await page.goto("/home");
    await page.getByTestId("tab-claim").click();
    await expect(page).toHaveURL(/\/claim$/);
    const flow = page.getByTestId("claim-flow");
    await expect(flow).toBeVisible();
    await expect(flow).toContainText("Étape 1 sur 4");

    // 1 · who: a store, by its link
    await page.getByTestId("claim-about-store").click();
    await page.getByTestId("claim-target-input").fill(`https://www.${demo.stores.resolved}/`);
    await page.getByTestId("claim-target-confirm").click();
    await expect(page.getByTestId("claim-target-ok")).toContainText("Chic Store");
    await page.getByTestId("claim-next").click();
    await expect(flow).toContainText("Étape 2 sur 4");

    // 2 · what happened
    await page
      .getByTestId("claim-text")
      .fill("Commandée beige en taille M, reçue marron en taille S trois jours plus tard.");
    await page.getByTestId("claim-title").fill(`Robe reçue dans une autre couleur (${mark})`);
    await page.getByTestId("claim-date").click();
    const dateSheet = page.getByTestId("claim-date-sheet");
    await expect(dateSheet).toBeVisible();
    await dateSheet.getByRole("button", { name: "Hier", exact: true }).click();
    await expect(dateSheet).toBeHidden();
    await page.getByTestId("claim-amount").fill("82");
    await page.getByTestId("claim-next").click();
    await expect(flow).toContainText("Étape 3 sur 4");

    // 3 · the proofs: none yet, straight to the review
    await expect(flow).toContainText("Au moins une photo ou une capture d'écran.");
    await page.getByTestId("claim-next").click();
    await expect(flow).toContainText("Étape 4 sur 4");

    // 4 · before sending: the photo rule is open, "Envoyer" stays off
    const photo = page.getByTestId("claim-check-photo");
    await expect(photo).toContainText("Au moins une photo ou une capture");
    await expect(photo).toHaveAttribute("role", "button"); // a check to do: it opens its step
    await expect(page.getByTestId("claim-check-target")).not.toHaveAttribute("role", "button");
    await expect(page.getByTestId("claim-send")).toBeDisabled();
    await expectNoLabelsIn(page.getByTestId("claim-preview"));

    // the missing check opens the proofs; a screenshot from the gallery (the web file input)
    await photo.click();
    await expect(flow).toContainText("Étape 3 sur 4");
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByTestId("claim-gallery").click(),
    ]);
    await chooser.setFiles({ name: "capture.png", mimeType: "image/png", buffer: PNG_1X1 });
    await expect(page.getByTestId("claim-proof-1")).toBeVisible();
    await expect(flow).toContainText("1 preuve");

    // back on the review: the rule is met, the claim could go now
    await page.getByTestId("claim-next").click();
    await expect(flow).toContainText("Étape 4 sur 4");
    await expect(page.getByTestId("claim-check-photo")).not.toHaveAttribute("role", "button");
    // the last check: who will see what, understood
    await expect(page.getByTestId("claim-send")).toBeDisabled();
    await page.getByTestId("claim-consent").click();
    await expect(page.getByTestId("claim-consent")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("claim-send")).toBeEnabled();
    // the draft is kept on the account while writing
    await expect(page.getByTestId("claim-saved")).toBeVisible();
    // not sent: a claim cannot be taken back (see the header)
  } finally {
    await deleteDrafts(request);
  }
});
