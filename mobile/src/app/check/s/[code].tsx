import { useLocalSearchParams } from "expo-router";

import { SharedReportScreen } from "@/features/public-links";

export default function SharedCheckRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <SharedReportScreen code={String(code ?? "")} />;
}
