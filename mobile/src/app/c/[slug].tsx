import { useLocalSearchParams } from "expo-router";

import { routeParam, TrustCardScreen } from "@/features/public-links";

/** `/c/<slug>`: a verified store's trust card (the website's URL), public, no sign-in. */
export default function TrustCardRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <TrustCardScreen slug={routeParam(slug)} />;
}
