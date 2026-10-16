import { useMe } from "@/lib/api";

import { audienceOf, type Audience } from "./data";

export * from "./data";

/** Who is using the app now (guest / buyer / store) and whether they are staff. */
export function useAudience(): { audience: Audience; staff: boolean; loading: boolean } {
  const { me, loading } = useMe();
  return {
    audience: audienceOf(me),
    staff: me?.role === "moderator" || me?.role === "admin",
    loading,
  };
}
