import { useLocalSearchParams } from "expo-router";

import { ProfileScreen } from "@/features/profile";

export default function ProfileRoute() {
  const { nickname, order } = useLocalSearchParams<{ nickname: string; order?: string }>();
  const nick = decodeURIComponent(String(nickname ?? "")).replace(/^@/, "");
  return (
    <ProfileScreen
      key={`${nick}:${order ?? ""}`}
      nickname={nick}
      orderId={order ? String(order) : null}
    />
  );
}
