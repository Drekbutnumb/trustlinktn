/**
 * "Remplir depuis ma page" in the page's hook (STO-8): the proposal is held apart from the draft,
 * the quiet save never sends it, "Enregistrer" saves it (the page's picture taken first),
 * "Annuler" drops it, the store never opens on top of it, and a page still being read is asked
 * again by itself.
 */
import "@testing-library/jest-dom/vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StoreDelivery, StoreDetails, StorePrefill, StoreSetup } from "../api";
import { reference } from "../components/steps/__tests__/fixtures";
import { deliveryDraftOf, UnsavedChangesError, useStoreSetup } from "../hooks/useStoreSetup";
import { PAGE_PICTURE_ID, PREFILL_POLL_MS } from "../prefill";

const api = vi.hoisted(() => ({
  getMyStore: vi.fn(),
  getStoreReference: vi.fn(),
  getStoreDetails: vi.fn(),
  getStoreDelivery: vi.fn(),
  saveStoreDetails: vi.fn(),
  saveStoreDelivery: vi.fn(),
  skipFirstProduct: vi.fn(),
  openMyStore: vi.fn(),
  uploadStorePicture: vi.fn(),
  getStorePrefill: vi.fn(),
  takePagePicture: vi.fn(),
}));
vi.mock("../api", () => api);

const STORE = { kind: "page", steps: [] } as unknown as StoreSetup;
const SAVED = {
  name: "Jasmin Déco",
  tagline: "Coussins brodés à Sousse.",
  categories: ["fashion"],
  hashtags: ["sousse"],
  logo: null,
} as unknown as StoreDetails;
const PICTURE = { id: "media-7", url: "https://s3.test/media/media-7.jpg" };
const LINE = "Coussins, nappes et rideaux brodés à la main à Sousse.";

const READY: StorePrefill = {
  state: "ready",
  refreshing: false,
  platform: "facebook",
  page_url: "https://www.facebook.com/jasmin.deco.demo",
  snapshot_id: "00000000-0000-4000-8000-0000000000aa",
  snapshot_at: "2026-10-06T09:00:00Z",
  last_result: null,
  tagline: { value: LINE, source: "page_description", shortened: false, removed: [] },
  categories: { value: ["home"], source: "page_description", words: ["coussin"] },
  hashtags: { value: ["faitmain", "sousse"], source: "page_description", left_out: 0 },
  logo: { source: "page_picture", url: "https://s3.test/store-photos/1.jpg" },
  expires_in: 300,
};
const READING: StorePrefill = {
  ...READY,
  state: "reading",
  refreshing: true,
  snapshot_id: null,
  snapshot_at: null,
  tagline: null,
  categories: null,
  hashtags: null,
  logo: null,
};

beforeEach(() => {
  api.getMyStore.mockResolvedValue(STORE);
  api.getStoreReference.mockResolvedValue(reference);
  api.getStoreDetails.mockResolvedValue(SAVED);
  api.getStoreDelivery.mockResolvedValue(deliveryDraftOf(null) as unknown as StoreDelivery);
  api.saveStoreDetails.mockImplementation((patch: Record<string, unknown>) =>
    Promise.resolve({
      ...SAVED,
      ...patch,
      logo: patch.logo_media_id ? PICTURE : null,
    }),
  );
  api.takePagePicture.mockResolvedValue(PICTURE);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function ready() {
  const hook = renderHook(() => useStoreSetup());
  await waitFor(() => expect(hook.result.current.load.status).toBe("ready"));
  return hook;
}

describe("Remplir depuis ma page", () => {
  it("fills the form with the proposal and saves nothing", async () => {
    api.getStorePrefill.mockResolvedValue(READY);
    const { result } = await ready();

    await act(() => result.current.fillFromPage());
    expect(result.current.prefill).toMatchObject({
      status: "proposed",
      fields: ["tagline", "categories", "hashtags", "logo"],
    });
    expect(result.current.details).toMatchObject({
      tagline: LINE,
      categories: ["fashion", "home"],
      hashtags: ["sousse", "faitmain"],
      logo: { id: PAGE_PICTURE_ID },
    });
    // a change elsewhere is saved alone; a change to a filled field stays with the proposal
    act(() => result.current.changeDetails({ store_type: "make" }));
    act(() => result.current.changeDetails({ tagline: `${LINE} Petites séries.` }));
    await waitFor(() => expect(api.saveStoreDetails).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(api.saveStoreDetails).toHaveBeenCalledWith({ store_type: "make" });
    expect(result.current.details.tagline).toBe(`${LINE} Petites séries.`);
    expect(api.takePagePicture).not.toHaveBeenCalled();
  });

  it("saves the proposal on Enregistrer, the page's picture first", async () => {
    api.getStorePrefill.mockResolvedValue(READY);
    const { result } = await ready();
    await act(() => result.current.fillFromPage());

    await act(() => result.current.keepPrefill());
    expect(api.takePagePicture).toHaveBeenCalledOnce();
    expect(api.saveStoreDetails).toHaveBeenNthCalledWith(1, { logo_media_id: "media-7" });
    expect(api.saveStoreDetails).toHaveBeenNthCalledWith(2, {
      tagline: LINE,
      categories: ["fashion", "home"],
      hashtags: ["sousse", "faitmain"],
    });
    expect(result.current.prefill).toMatchObject({ status: "kept" });
    expect(result.current.details.logo).toEqual(PICTURE);
  });

  it("puts the form back on Annuler and opens only without a proposal held", async () => {
    api.getStorePrefill.mockResolvedValue(READY);
    api.openMyStore.mockResolvedValue(STORE);
    const { result } = await ready();
    await act(() => result.current.fillFromPage());

    await expect(result.current.openStore()).rejects.toBeInstanceOf(UnsavedChangesError);
    expect(api.openMyStore).not.toHaveBeenCalled();
    act(() => result.current.undoPrefill());
    expect(result.current.prefill).toEqual({ status: "idle" });
    expect(result.current.details).toMatchObject({
      tagline: "Coussins brodés à Sousse.",
      categories: ["fashion"],
      hashtags: ["sousse"],
      logo: null,
    });
    await act(() => result.current.openStore());
    expect(api.openMyStore).toHaveBeenCalledOnce();
    expect(api.saveStoreDetails).not.toHaveBeenCalled();
  });

  it("asks again while the page is being read, then fills", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getStorePrefill.mockResolvedValueOnce(READING).mockResolvedValue(READY);
    const { result } = await ready();

    let done!: Promise<void>;
    act(() => {
      done = result.current.fillFromPage();
    });
    await waitFor(() => expect(result.current.prefill).toEqual({ status: "reading" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREFILL_POLL_MS);
      await done;
    });
    expect(api.getStorePrefill).toHaveBeenCalledTimes(2);
    expect(result.current.prefill).toMatchObject({ status: "proposed" });
  });

  it("says when the page could not be read, or when it gives nothing new", async () => {
    api.getStorePrefill.mockResolvedValueOnce({
      ...READING,
      state: "unavailable",
      refreshing: false,
      last_result: "blocked",
    });
    const { result } = await ready();
    await act(() => result.current.fillFromPage());
    expect(result.current.prefill).toEqual({ status: "unavailable", lastResult: "blocked" });

    api.getStorePrefill.mockResolvedValueOnce({
      ...READY,
      tagline: null,
      categories: { value: ["fashion"], source: "page_bio", words: ["robe"] },
      hashtags: { value: ["sousse"], source: "page_bio", left_out: 1 },
      logo: null,
    });
    await act(() => result.current.fillFromPage());
    expect(result.current.prefill).toMatchObject({ status: "empty" });
    expect(result.current.details.categories).toEqual(["fashion"]);
  });
});
