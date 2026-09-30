/**
 * `device_key` (api map 2.1): a stable random id per browser, sent on every OTP
 * verify. It feeds reporter independence and "one reaction per device"; it is not
 * a secret, so localStorage is the right place (16-128 chars).
 */
const STORAGE_KEY = "tl_device_key";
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

/** The device key, created on first use. Returns `null` on the server. */
export function getDeviceKey(): string | null {
  if (typeof window === "undefined") return null;
  if (memoryKey) return memoryKey;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && stored.length >= 16 && stored.length <= 128) {
      memoryKey = stored;
      return stored;
    }
  } catch {
    // Private mode / blocked storage: fall back to a per-tab key.
  }
  memoryKey = randomKey();
  try {
    window.localStorage.setItem(STORAGE_KEY, memoryKey);
  } catch {
    // Keep the in-memory key for this tab.
  }
  return memoryKey;
}
