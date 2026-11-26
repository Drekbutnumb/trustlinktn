import { Redirect, type Href } from "expo-router";

import { entryTarget } from "@/features/shell";
import { useAuth } from "@/lib/auth";

export default function Index() {
  const { status } = useAuth();
  const href = entryTarget(status);
  if (!href) return null;
  return <Redirect href={href as Href} />;
}
