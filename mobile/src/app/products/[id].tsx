import { useLocalSearchParams } from "expo-router";

import { ProductScreen, WALK_PARAM, WALK_VALUE } from "@/features/market";

/** One product (`/products/<id>`, a shared link opens it too); `?focus=thread` opens at its
 * questions; `?from=market` (opened from the Marché) walks the Marché's list. */
export default function ProductRoute() {
  const params = useLocalSearchParams<{ id: string; focus?: string; [WALK_PARAM]?: string }>();
  return (
    <ProductScreen
      key={params.id}
      id={decodeURIComponent(String(params.id))}
      focus={params.focus === "thread" ? "thread" : null}
      walk={params[WALK_PARAM] === WALK_VALUE}
    />
  );
}
