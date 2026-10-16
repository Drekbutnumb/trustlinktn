/**
 * The phone's own hook of the store page: a reader's choice kept on this phone (the products' view,
 * the cards' size), the website's `useDeviceChoice` with the phone's storage instead of
 * localStorage. A convenience only: nothing else depends on it.
 */
import { useCallback, useState } from "react";

import { getItem, setItem } from "@/lib/storage";

export function usePhoneChoice<T extends string>(
  storageKey: string,
  read: (stored: string | null) => T,
): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => read(getItem(storageKey)));
  const set = useCallback(
    (next: T) => {
      setValue(next);
      setItem(storageKey, next);
    },
    [storageKey],
  );
  return [value, set];
}
