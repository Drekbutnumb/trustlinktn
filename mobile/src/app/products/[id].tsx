import { useLocalSearchParams } from "expo-router";

import { ProductScreen, WALK_PARAM, WALK_VALUE } from "@/features/market";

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
