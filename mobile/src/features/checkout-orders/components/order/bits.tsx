import type { ReactNode } from "react";
import { View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTheme } from "@/theme";

export function TodoTitle({ children }: { children: ReactNode }) {
  return (
    <Text face="display" weight={700} size={18.5} lineHeight={24}>
      {children}
    </Text>
  );
}

export function TodoText({ children }: { children: ReactNode }) {
  return (
    <Text size={14} tone="muted" lineHeight={21}>
      {children}
    </Text>
  );
}

export function LeftLine({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <View style={{ paddingTop: 3 }}>
        <Icon name="timer" size={15} tone="warnText" />
      </View>
      <Text size={14} tone="muted" lineHeight={21} style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

export function Pair({ first, second }: { first: ReactNode; second: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <View style={{ flex: 1 }}>{first}</View>
      <View style={{ flex: 1 }}>{second}</View>
    </View>
  );
}

export function FactRow({
  k,
  children,
  last = false,
  mono = false,
}: {
  k: string;
  children: ReactNode;
  last?: boolean;
  mono?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        gap: 10,
        paddingVertical: 7,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: theme.colors.line2,
      }}
    >
      <Text size={13} tone="muted" style={{ flexShrink: 1 }}>
        {k}
      </Text>
      <Text size={13} weight={700} face={mono ? "mono" : "sans"}>
        {children}
      </Text>
    </View>
  );
}
