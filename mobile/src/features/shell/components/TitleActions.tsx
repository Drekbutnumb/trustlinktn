import { type ReactNode } from "react";
import { View } from "react-native";

import { AssistantButton } from "@/features/assistant";
import { useMe } from "@/lib/api";

import { Bell } from "./Bell";
import { PreferencesButton } from "./Preferences";

/**
 * The end of a tab's title row (the website's AppPage controls + the assistant's bubble): the
 * assistant (hidden while its module is off), then the bell for an account, or the preferences
 * globe for a guest (the website's language pill and light / dark switch: a guest has no
 * Profil tab). `children` come last (Accueil's "Se connecter").
 *
 * `id` prefixes the test ids, so each tab's buttons stay apart while the tabs stay mounted.
 * `prefs={false}` leaves the guest's globe out (Profil has the preferences on the screen itself).
 * The same on every tab (Accueil, Vérifier, Communautés, Profil, the Marché): one bell, one count.
 */
export function TitleActions({
  id,
  prefs = true,
  children,
}: {
  id: string;
  prefs?: boolean;
  children?: ReactNode;
}) {
  const { isSignedIn, loading } = useMe();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <AssistantButton testID={`${id}-assistant`} />
      {isSignedIn ? (
        <Bell testID={`${id}-bell`} />
      ) : loading || !prefs ? null : (
        <PreferencesButton testID={`${id}-prefs`} />
      )}
      {children}
    </View>
  );
}
