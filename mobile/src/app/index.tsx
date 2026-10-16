import { Redirect } from "expo-router";

/** The app opens on Accueil (guests too: home, Vérifier and Communautés are open to all). */
export default function Index() {
  return <Redirect href="/(tabs)/home" />;
}
