import { useMe } from "@/lib/api";

import { audienceOf, type Audience } from "./data";

export * from "./data";
export { Bell } from "./components/Bell";
export { PreferencesButton, PreferencesCard, PreferencesSheet } from "./components/Preferences";
export { TitleActions } from "./components/TitleActions";
export { useRefocus } from "./useRefocus";

/** Who is using the app now (guest / buyer / store) and whether they are staff. */
export function useAudience(): { audience: Audience; staff: boolean; loading: boolean } {
  const { me, loading } = useMe();
  return {
    audience: audienceOf(me),
    staff: me?.role === "moderator" || me?.role === "admin",
    loading,
  };
}
