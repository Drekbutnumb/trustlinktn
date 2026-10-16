import { useLocalSearchParams } from "expo-router";

import { SharedReportScreen } from "@/features/public-links";

/**
 * A shared store report (`/check/s/<code>`, what "Partager" on a store's report copies): its
 * neutral preview, open to guests, as on the website (frontend/src/app/[locale]/(app)/check/s).
 */
export default function SharedCheckRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <SharedReportScreen code={String(code ?? "")} />;
}
