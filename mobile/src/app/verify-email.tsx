import { useLocalSearchParams } from "expo-router";

import { emailToken, VerifyEmailScreen } from "@/features/public-links";

/** `/verify-email?token=`: the confirmation e-mail's link (the website's URL), no sign-in. */
export default function VerifyEmailRoute() {
  const { token } = useLocalSearchParams<{ token?: string | string[] }>();
  return <VerifyEmailScreen token={emailToken(token)} />;
}
