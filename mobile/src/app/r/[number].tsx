import { useLocalSearchParams } from "expo-router";

import { ReceiptScreen, routeParam } from "@/features/public-links";

export default function ReceiptRoute() {
  const { number } = useLocalSearchParams<{ number: string }>();
  return <ReceiptScreen number={routeParam(number)} />;
}
