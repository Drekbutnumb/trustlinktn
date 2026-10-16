import { useLocalSearchParams } from "expo-router";

import { OrderLinkScreen, routeParam } from "@/features/public-links";

/** `/o/<token>` (`?do=<move>` after the sign-in): the WhatsApp order link (the website's URL). */
export default function OrderLinkRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <OrderLinkScreen token={routeParam(token)} />;
}
