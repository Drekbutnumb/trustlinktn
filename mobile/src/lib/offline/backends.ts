import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

import { OFFLINE_DIR, OFFLINE_WEB_PREFIX } from "./data";

export interface OfflineBackend {
  read(name: string): string | null;
  write(name: string, text: string): void;
  remove(name: string): void;
  names(): string[];
  clear(): void;
}

export function memoryBackend(): OfflineBackend {
  const files = new Map<string, string>();
  return {
    read: (name) => files.get(name) ?? null,
    write: (name, text) => void files.set(name, text),
    remove: (name) => void files.delete(name),
    names: () => [...files.keys()],
    clear: () => files.clear(),
  };
}

export function webBackend(storage: Storage): OfflineBackend {
  const keys = () => {
    const out: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k?.startsWith(OFFLINE_WEB_PREFIX)) out.push(k);
    }
    return out;
  };
  return {
    read: (name) => storage.getItem(OFFLINE_WEB_PREFIX + name),
    write: (name, text) => storage.setItem(OFFLINE_WEB_PREFIX + name, text),
    remove: (name) => storage.removeItem(OFFLINE_WEB_PREFIX + name),
    names: () => keys().map((k) => k.slice(OFFLINE_WEB_PREFIX.length)),
    clear: () => keys().forEach((k) => storage.removeItem(k)),
  };
}

export function fileBackend(): OfflineBackend {
  const dir = new Directory(Paths.document, OFFLINE_DIR);
  const ensure = () => {
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  };
  const file = (name: string) => new File(dir, name);
  return {
    read: (name) => {
      const f = file(name);
      return f.exists ? f.textSync() : null;
    },
    write: (name, text) => {
      ensure();
      file(name).write(text);
    },
    remove: (name) => {
      const f = file(name);
      if (f.exists) f.delete();
    },
    names: () => (dir.exists ? dir.list().map((entry) => entry.name) : []),
    clear: () => {
      if (dir.exists) dir.delete();
    },
  };
}

export function platformBackend(): OfflineBackend {
  try {
    if (Platform.OS === "web") {
      const storage = globalThis.localStorage;
      return storage ? webBackend(storage) : memoryBackend();
    }
    return fileBackend();
  } catch {
    return memoryBackend();
  }
}
