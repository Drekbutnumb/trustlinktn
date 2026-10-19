import { useLocalSearchParams } from "expo-router";

import { OrderLinkScreen, routeParam } from "@/features/public-links";

export default function OrderLinkRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <OrderLinkScreen token={routeParam(token)} />;
}
