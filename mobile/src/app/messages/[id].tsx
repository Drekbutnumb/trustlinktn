import { useLocalSearchParams } from "expo-router";

import { ConversationScreen } from "@/features/messages";

/** One conversation (website `/messages?c=<id>`). */
export default function ConversationRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ConversationScreen id={String(id)} />;
}
