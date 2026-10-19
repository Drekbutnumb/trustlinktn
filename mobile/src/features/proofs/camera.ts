import * as ImagePicker from "expo-image-picker";

import type { PickedAsset } from "@/lib/api";

export type CameraAccess = "granted" | "denied" | "unavailable";

export async function askCamera(): Promise<CameraAccess> {
  try {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    return perm.granted ? "granted" : "denied";
  } catch {
    return "unavailable";
  }
}

export type Filmed =
  | { status: "filmed"; asset: PickedAsset }
  | { status: "cancelled" }
  | { status: "denied" }
  | { status: "unavailable" };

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
