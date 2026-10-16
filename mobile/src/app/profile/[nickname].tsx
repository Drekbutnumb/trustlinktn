import { useLocalSearchParams } from "expo-router";

import { ProfileScreen } from "@/features/profile";

/** A member's profile (`/profile/<nickname>`, `?order=<id>` for a store inside an order), as on the website. */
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
