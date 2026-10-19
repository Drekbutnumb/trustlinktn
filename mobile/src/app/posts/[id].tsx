import { useLocalSearchParams } from "expo-router";

import { PostScreen } from "@/features/communities";

export default function PostRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PostScreen key={id} id={String(id)} />;
}
