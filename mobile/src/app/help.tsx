import { HelpScreen } from "@/features/info";
import { HelpTopics } from "@/features/settings";

export default function HelpRoute() {
  return <HelpScreen topics={<HelpTopics />} />;
}
