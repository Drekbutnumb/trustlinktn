import "@testing-library/jest-dom/vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

import type { StoreDelivery, StoreReference, StoreSetup } from "../api";
import { deliveryDraftOf, UnsavedChangesError, useStoreSetup } from "../hooks/useStoreSetup";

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
}));
vi.mock("../api", () => api);

const STORE = { kind: "page", steps: [] } as unknown as StoreSetup;
const EMPTY = deliveryDraftOf(null);

/** A promise the test resolves by hand (an answer still on its way). */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

beforeEach(() => {
  api.getMyStore.mockResolvedValue(STORE);
  api.getStoreReference.mockResolvedValue({} as StoreReference);
  api.getStoreDetails.mockResolvedValue({ name: null });
  api.getStoreDelivery.mockResolvedValue(EMPTY as unknown as StoreDelivery);
});

afterEach(() => vi.clearAllMocks());

describe("saving the delivery", () => {
  it("sends one save at a time, the next one with the latest values", async () => {
    const first = deferred<StoreDelivery>();
    api.saveStoreDelivery
      .mockReturnValueOnce(first.promise)
      .mockImplementation((body: unknown) => Promise.resolve(body as StoreDelivery));
    const { result } = renderHook(() => useStoreSetup());
    await waitFor(() => expect(result.current.load.status).toBe("ready"));

    act(() => result.current.changeDelivery({ ...EMPTY, ships_from: "tunis" }));
    act(() => result.current.changeDelivery({ ...EMPTY, ships_from: "tunis", modes: ["own"] }));
    act(() =>
      result.current.changeDelivery({
        ...EMPTY,
        ships_from: "tunis",
        modes: ["own"],
        fee_plan: "flat",
        flat_fee: 7,
      }),
    );
    // the second and third changes wait for the first answer...
    expect(api.saveStoreDelivery).toHaveBeenCalledTimes(1);
    // ...and the old answer never replaces what is on screen
    await act(async () => first.resolve({ ...EMPTY, ships_from: "tunis" } as StoreDelivery));
    await waitFor(() => expect(api.saveStoreDelivery).toHaveBeenCalledTimes(2));
    expect(api.saveStoreDelivery).toHaveBeenLastCalledWith(
      expect.objectContaining({ modes: ["own"], fee_plan: "flat", flat_fee: 7 }),
    );
    await waitFor(() => expect(result.current.saving).toBe("saved"));
    expect(result.current.delivery).toMatchObject({ modes: ["own"], fee_plan: "flat" });
  });
});

describe("saves and the read after them", () => {
  it("sends a change made while the set-up is being read again", async () => {
    api.saveStoreDelivery.mockImplementation((body: unknown) =>
      Promise.resolve(body as StoreDelivery),
    );
    const { result } = renderHook(() => useStoreSetup());
    await waitFor(() => expect(result.current.load.status).toBe("ready"));
    const reading = deferred<StoreSetup>();
    api.getMyStore.mockReturnValueOnce(reading.promise); // the read after the first save hangs

    await act(async () => result.current.changeDelivery({ ...EMPTY, modes: ["own"] }));
    await waitFor(() => expect(api.getMyStore).toHaveBeenCalledTimes(2));
    act(() => result.current.changeDelivery({ ...EMPTY, modes: ["own", "pickup"] }));
    await waitFor(() => expect(api.saveStoreDelivery).toHaveBeenCalledTimes(2));
    expect(api.saveStoreDelivery).toHaveBeenLastCalledWith(
      expect.objectContaining({ modes: ["own", "pickup"] }),
    );
    await act(async () => reading.resolve(STORE));
  });

  it("keeps a refused field's error when the other form saves, and never opens over it", async () => {
    api.saveStoreDetails.mockRejectedValue(
      new ApiError({
        status: 422,
        code: "phone_number_not_allowed",
        message: "x",
        details: { field: "tagline" },
      }),
    );
    api.saveStoreDelivery.mockImplementation((body: unknown) =>
      Promise.resolve(body as StoreDelivery),
    );
    const { result } = renderHook(() => useStoreSetup());
    await waitFor(() => expect(result.current.load.status).toBe("ready"));

    act(() => result.current.changeDetails({ tagline: "Appelez le 22 123 456" }));
    await waitFor(() => expect(result.current.errors.tagline).toBe("phone_number_not_allowed"), {
      timeout: 2000,
    });
    await act(async () => result.current.changeDelivery({ ...EMPTY, modes: ["own"] }));
    await waitFor(() => expect(api.saveStoreDelivery).toHaveBeenCalledTimes(1));
    expect(result.current.errors.tagline).toBe("phone_number_not_allowed");
    expect(result.current.saving).toBe("error");

    await expect(result.current.openStore()).rejects.toBeInstanceOf(UnsavedChangesError);
    expect(api.openMyStore).not.toHaveBeenCalled();
  });
});
