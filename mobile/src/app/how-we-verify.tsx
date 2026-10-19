import { useLocalSearchParams } from "expo-router";

import { HowWeVerifyScreen } from "@/features/journey";

export default function HowWeVerifyRoute() {
  const { tier } = useLocalSearchParams<{ tier?: string }>();
  return <HowWeVerifyScreen tier={typeof tier === "string" ? tier : null} />;
}
