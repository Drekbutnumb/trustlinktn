/**
 * The recorder's camera on the phone: the phone's own camera app films one video (expo-image-picker,
 * videos only, stopped by the camera at the longest recording when it can). The kit's
 * `pickFiles({ camera: true, videos: true })` asks for photos AND videos, which Android's camera
 * takes as a photo (ACTION_IMAGE_CAPTURE), so the recorder asks for a video here (no new package:
 * the same expo-image-picker). The browser preview opens a file input that takes a video.
 */
import * as ImagePicker from "expo-image-picker";

import type { PickedAsset } from "@/lib/api";

/** How asking for the camera ended. */
export type CameraAccess = "granted" | "denied" | "unavailable";

/** Asks for the camera before the server opens a session (a refusal wastes no session). */
export async function askCamera(): Promise<CameraAccess> {
  try {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    return perm.granted ? "granted" : "denied";
  } catch {
    return "unavailable";
  }
}

/** How a recording ended: a video, nothing kept, the camera refused, or no camera to film. */
export type Filmed =
  | { status: "filmed"; asset: PickedAsset }
  | { status: "cancelled" }
  | { status: "denied" }
  | { status: "unavailable" };

/** Films one video with the phone's camera, `maxSeconds` at most (the camera stops by itself). */
export async function recordVideo(maxSeconds: number): Promise<Filmed> {
  try {
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ["videos"],
      videoMaxDuration: Math.max(1, Math.floor(maxSeconds)),
      cameraType: ImagePicker.CameraType.back,
      quality: 1,
      exif: false,
    });
    if (r.canceled || !r.assets?.length) return { status: "cancelled" };
    return { status: "filmed", asset: r.assets[0]! };
  } catch (error) {
    const text = String((error as { message?: string } | null)?.message ?? error).toLowerCase();
    return text.includes("permission") ? { status: "denied" } : { status: "unavailable" };
  }
}
