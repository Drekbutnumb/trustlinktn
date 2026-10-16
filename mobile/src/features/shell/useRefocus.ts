import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

/**
 * Runs `onRefocus` each time the screen gets the focus back (a tab chosen again, a pushed screen
 * closed), never on its first focus (the screen loads by itself then). Tab screens stay mounted,
 * so this is how their numbers follow what changed elsewhere (the website remounts its pages).
 */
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
