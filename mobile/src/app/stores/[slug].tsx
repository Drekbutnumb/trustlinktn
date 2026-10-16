import { useLocalSearchParams } from "expo-router";

import { StorePageScreen } from "@/features/store-page";

/** A store's page (the website's /stores/[slug]): public, no sign-in. */
export default function StoreRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const raw = Array.isArray(slug) ? slug[0] : slug;
  let value = raw ?? "";
  try {
    value = decodeURIComponent(value);
  } catch {
    // a slug with a stray "%": keep it as it came
  }
  return <StorePageScreen slug={value} />;
}
