/**
 * `pickFiles` on the phone: a refused camera permission is told apart from a cancel and reaches
 * the frame's notice (`onPermissionDenied`), while the callers still get `[]`.
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as ImagePicker from "expo-image-picker";

import { onPermissionDenied, pickFiles, pickFilesResult } from "@/lib/api/files";

jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

const picker = ImagePicker as unknown as {
  requestCameraPermissionsAsync: jest.Mock<() => Promise<unknown>>;
  launchCameraAsync: jest.Mock<() => Promise<unknown>>;
  launchImageLibraryAsync: jest.Mock<() => Promise<unknown>>;
};

const photo = { uri: "file:///photo.jpg", width: 10, height: 10 };

beforeEach(() => {
  picker.requestCameraPermissionsAsync.mockReset();
  picker.launchCameraAsync.mockReset();
  picker.launchImageLibraryAsync.mockReset();
});

describe("pickFilesResult", () => {
  it("says denied when the camera is refused, without opening it", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
    await expect(pickFilesResult({ camera: true })).resolves.toEqual({
      status: "denied",
      permission: "camera",
      canAskAgain: false,
    });
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it("says cancelled when the reader closes the camera or the library", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    picker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null });
    await expect(pickFilesResult({ camera: true })).resolves.toEqual({ status: "cancelled" });
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });
    await expect(pickFilesResult()).resolves.toEqual({ status: "cancelled" });
  });

  it("gives the files picked", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [photo] });
    await expect(pickFilesResult({ multiple: true })).resolves.toEqual({
      status: "picked",
      assets: [photo],
    });
  });
});

describe("pickFiles", () => {
  it("answers [] and tells the notice once when the camera is refused", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
    const heard: unknown[] = [];
    const stop = onPermissionDenied((denied) => heard.push(denied));
    await expect(pickFiles({ camera: true })).resolves.toEqual([]);
    expect(heard).toEqual([{ permission: "camera", canAskAgain: true }]);

    // a cancel is not a refusal
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    picker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null });
    await expect(pickFiles({ camera: true })).resolves.toEqual([]);
    expect(heard).toHaveLength(1);

    // stopped listening: nothing more
    stop();
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
    await expect(pickFiles({ camera: true })).resolves.toEqual([]);
    expect(heard).toHaveLength(1);
  });

  it("answers the assets when picked", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [photo] });
    await expect(pickFiles()).resolves.toEqual([photo]);
  });
});
