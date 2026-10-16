import { useLocalSearchParams } from "expo-router";

import { ProductScreen } from "@/features/market";

/** One product (`/products/<id>`, a shared link opens it too); `?focus=thread` opens at its questions. */
export default function ProductRoute() {
  const { id, focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  return (
    <ProductScreen
      key={id}
      id={decodeURIComponent(String(id))}
      focus={focus === "thread" ? "thread" : null}
    />
  );
}
