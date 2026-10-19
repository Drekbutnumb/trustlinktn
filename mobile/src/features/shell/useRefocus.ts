import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

export function useRefocus(onRefocus: () => void): void {
  const seen = useRef(false);
  const latest = useRef(onRefocus);
  useEffect(() => {
    latest.current = onRefocus;
  });
  useFocusEffect(
    useCallback(() => {
      if (seen.current) latest.current();
      seen.current = true;
    }, []),
  );
}
