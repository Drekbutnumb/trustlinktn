import { useLocalSearchParams } from "expo-router";

import { DisputeScreen } from "@/features/dispute";

function plain(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function DisputeRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ref = plain(String(id ?? ""));
  return <DisputeScreen key={ref} id={ref} />;
}
