import { type ReactNode } from "react";
import { View } from "react-native";

import { AssistantButton } from "@/features/assistant";
import { useMe } from "@/lib/api";

import { Bell } from "./Bell";
import { PreferencesButton } from "./Preferences";

export function TitleActions({
  id,
  prefs = true,
  children,
}: {
  id: string;
  prefs?: boolean;
  children?: ReactNode;
}) {
  const { isSignedIn, loading } = useMe();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <AssistantButton testID={`${id}-assistant`} />
      {isSignedIn ? (
        <Bell testID={`${id}-bell`} />
      ) : loading || !prefs ? null : (
        <PreferencesButton testID={`${id}-prefs`} />
      )}
      {children}
    </View>
  );
}
