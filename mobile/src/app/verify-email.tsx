import { useLocalSearchParams } from "expo-router";

import { emailToken, VerifyEmailScreen } from "@/features/public-links";

export default function VerifyEmailRoute() {
  const { token } = useLocalSearchParams<{ token?: string | string[] }>();
  return <VerifyEmailScreen token={emailToken(token)} />;
}
