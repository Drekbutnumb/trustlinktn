import { useLocalSearchParams } from "expo-router";

import { SharedCheck } from "@/features/verify";

/** A shared store report (`/check/s/<code>`): opens the store's report in "Vérifier". */
export default function SharedCheckRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <SharedCheck code={String(code ?? "")} />;
}
