// @vitest-environment node
/**
 * The pure rules of the store part of the sign-up (docs/design/signup-desktop.dc.html): the
 * live hint under the name of a store born here, the file kinds of the screenshot import and
 * the file size in plain words.
 */
import { describe, expect, it, vi } from "vitest";

import { getNativeStoreLimits } from "../api";
import {
  formatFileSize,
  isShotMime,
  SHOT_ACCEPT,
  STORE_NAME_MAX,
  STORE_NAME_MIN,
  storeNameStatus,
} from "../rules";

describe("storeNameStatus", () => {
  it("is empty until something is typed (spaces do not count)", () => {
    expect(storeNameStatus("")).toBe("empty");
    expect(storeNameStatus("   ")).toBe("empty");
  });

  it("asks for three letters at least", () => {
    expect(STORE_NAME_MIN).toBe(3);
    expect(storeNameStatus("D")).toBe("short");
    expect(storeNameStatus("Da")).toBe("short");
    expect(storeNameStatus(" Da ")).toBe("short");
    expect(storeNameStatus("Dar")).toBe("ok");
    expect(storeNameStatus("Dar Jasmin")).toBe("ok");
  });

  it("counts letters, not bytes (Arabic names)", () => {
    expect(storeNameStatus("دا")).toBe("short");
    expect(storeNameStatus("دار")).toBe("ok");
    expect(storeNameStatus("دار الياسمين")).toBe("ok");
  });

  it("keeps the drawing's limit of the field", () => {
    expect(STORE_NAME_MAX).toBe(40);
  });
});

describe("the screenshot's file kinds", () => {
  it("accepts PNG, JPG and WebP only", () => {
    expect(SHOT_ACCEPT).toBe("image/png,image/jpeg,image/webp");
    for (const mime of ["image/png", "image/jpeg", "image/webp", "IMAGE/PNG"]) {
      expect(isShotMime(mime)).toBe(true);
    }
    for (const mime of ["application/pdf", "video/mp4", "text/plain", "image/gif", ""]) {
      expect(isShotMime(mime)).toBe(false);
    }
  });
});

describe("formatFileSize", () => {
  it("says whole kilobytes, at least one", () => {
    expect(formatFileSize(0, "fr")).toEqual({ value: "1", unit: "kb" });
    expect(formatFileSize(100, "fr")).toEqual({ value: "1", unit: "kb" });
    expect(formatFileSize(348 * 1024, "fr")).toEqual({ value: "348", unit: "kb" });
  });

  it("says megabytes with one decimal from one megabyte, in the page's decimal mark", () => {
    const mb = 1024 * 1024;
    expect(formatFileSize(mb, "fr")).toEqual({ value: "1,0", unit: "mb" });
    expect(formatFileSize(1.25 * mb, "fr")).toEqual({ value: "1,3", unit: "mb" });
    expect(formatFileSize(1.25 * mb, "en")).toEqual({ value: "1.3", unit: "mb" });
    expect(formatFileSize(7.04 * mb, "en")).toEqual({ value: "7.0", unit: "mb" });
  });

  it("keeps Latin digits in Arabic", () => {
    const mb = 1024 * 1024;
    expect(formatFileSize(348 * 1024, "ar").value).toMatch(/^[0-9]+$/);
    expect(formatFileSize(2.5 * mb, "ar").value).toMatch(/^[0-9]+[^0-9][0-9]$/);
    expect(formatFileSize(2.5 * mb, "ar").value).not.toMatch(/[٠-٩]/);
  });
});

describe("the limits a store born here starts with", () => {
  function clientWith(limits: Record<string, unknown>) {
    const GET = vi.fn(() =>
      Promise.resolve({ data: { limits }, response: new Response(null, { status: 200 }) }),
    );
    return { GET } as unknown as Parameters<typeof getNativeStoreLimits>[0];
  }

  it("come from the server's settings (GET /reference/stores)", async () => {
    const client = clientWith({ native_open_orders_max: 4, native_finished_orders_to_unlock: 2 });
    await expect(getNativeStoreLimits(client)).resolves.toEqual({
      openOrdersMax: 4,
      finishedOrdersToUnlock: 2,
    });
    await expect(getNativeStoreLimits(clientWith({}))).resolves.toBeNull();
  });
});
