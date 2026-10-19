import { Platform } from "react-native";

import { getItem, KEYS, setItem } from "@/lib/storage";

export const APP_PLATFORM: "android" | "ios" | "web" =
  Platform.OS === "android" ? "android" : Platform.OS === "ios" ? "ios" : "web";

const KEY_LENGTH = 32;
let memoryKey: string | null = null;

function randomKey(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(KEY_LENGTH);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export function getDeviceKey(): string | null {
  if (memoryKey) return memoryKey;
  const stored = getItem(KEYS.deviceKey);
  if (stored && stored.length >= 16 && stored.length <= 128) {
    memoryKey = stored;
    return stored;
  }
  memoryKey = randomKey();
  setItem(KEYS.deviceKey, memoryKey);
  return memoryKey;
}
