import { useLocalSearchParams } from "expo-router";

import { StorePageScreen } from "@/features/store-page";

export default function StoreRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const raw = Array.isArray(slug) ? slug[0] : slug;
  let value = raw ?? "";
  try {
    value = decodeURIComponent(value);
  } catch {}
  return <StorePageScreen slug={value} />;
}
