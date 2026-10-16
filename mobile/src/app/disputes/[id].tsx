import { useLocalSearchParams } from "expo-router";

import { DisputeScreen } from "@/features/dispute";

/** A param as the reader wrote it (the router already decodes; a stray "%" stays as it is). */
function plain(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * One dispute (website `/disputes/[id]`): by the parties' claim id or by its public case number,
 * so a shared link opens the same page.
 */
export default function DisputeRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ref = plain(String(id ?? ""));
  return <DisputeScreen key={ref} id={ref} />;
}
