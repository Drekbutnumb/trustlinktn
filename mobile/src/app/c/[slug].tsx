import { useLocalSearchParams } from "expo-router";

import { routeParam, TrustCardScreen } from "@/features/public-links";

export default function TrustCardRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <TrustCardScreen slug={routeParam(slug)} />;
}
