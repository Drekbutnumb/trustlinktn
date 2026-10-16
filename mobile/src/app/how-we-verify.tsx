import { useLocalSearchParams } from "expo-router";

import { HowWeVerifyScreen } from "@/features/journey";

/**
 * `/how-we-verify`: "Comment on vérifie" (the website's landing section `#verif`), with the five
 * steps, the public states of a dispute and the level map; `?tier=` marks a scan's tier on the map.
 */
export default function HowWeVerifyRoute() {
  const { tier } = useLocalSearchParams<{ tier?: string }>();
  return <HowWeVerifyScreen tier={typeof tier === "string" ? tier : null} />;
}
