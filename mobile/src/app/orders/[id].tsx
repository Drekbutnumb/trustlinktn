import { useLocalSearchParams } from "expo-router";

import { OrderScreen } from "@/features/checkout-orders";

export default function OrderPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <OrderScreen key={id} id={id} />;
}
