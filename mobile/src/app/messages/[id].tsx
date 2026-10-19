import { useLocalSearchParams } from "expo-router";

import { ConversationScreen } from "@/features/messages";

export default function ConversationRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ConversationScreen id={String(id)} />;
}
