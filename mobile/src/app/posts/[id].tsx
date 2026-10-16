import { useLocalSearchParams } from "expo-router";

import { PostScreen } from "@/features/communities";

/** One community post: `/posts/<id>`, the website's URL (drawing post-desktop). */
export default function PostRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PostScreen key={id} id={String(id)} />;
}
