import { HelpScreen } from "@/features/info";
import { HelpTopics } from "@/features/settings";

/**
 * `/help` (the website's URL): "Aide" for everyone, the help topics of Paramètres › Aide, then who
 * to ask. Public; signed in, "Aide" opens Paramètres › Aide itself (`helpHref()`).
 */
export default function HelpRoute() {
  return <HelpScreen topics={<HelpTopics />} />;
}
