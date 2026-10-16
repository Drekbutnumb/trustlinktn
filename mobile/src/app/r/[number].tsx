import { useLocalSearchParams } from "expo-router";

import { ReceiptScreen, routeParam } from "@/features/public-links";

/** `/r/<number>`: the QR code printed on a receipt (the website's URL), public, no sign-in. */
export default function ReceiptRoute() {
  const { number } = useLocalSearchParams<{ number: string }>();
  return <ReceiptScreen number={routeParam(number)} />;
}
