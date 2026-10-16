import { useLocalSearchParams } from "expo-router";

import { OrderScreen } from "@/features/checkout-orders";

/** `/orders/<id>`: one order (the buyer's view; `?as=store` for the store of the order). */
export default function OrderPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <OrderScreen key={id} id={id} />;
}
