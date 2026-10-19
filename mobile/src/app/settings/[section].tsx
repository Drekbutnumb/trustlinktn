import { useLocalSearchParams } from "expo-router";

import { sectionOf, SettingsSectionScreen } from "@/features/settings";

export default function SettingsSectionRoute() {
  const { section, email_token } = useLocalSearchParams<{
    section: string;
    email_token?: string;
  }>();
  const key = sectionOf(String(section ?? ""));
  return (
    <SettingsSectionScreen
      key={key}
      section={key}
      emailToken={email_token ? String(email_token) : null}
    />
  );
}
