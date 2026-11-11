import { Image } from "expo-image";
import { View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTheme } from "@/theme";

import { TINTS, tintTokens, type TintCode } from "./product";

function tintColors(tint: string | null | undefined) {
  const code = (TINTS as readonly string[]).includes(tint ?? "") ? (tint as TintCode) : "ardoise";
  return tintTokens(code);
}

export type StoreBannerProps = {
  coverUrl?: string | null;
  tint?: string | null;
  company?: boolean;
  height?: number;
};

export function StoreBanner({ coverUrl, tint, company = false, height = 56 }: StoreBannerProps) {
  const theme = useTheme();
  const keys = tintColors(tint);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        height,
        borderRadius: theme.radii.tile,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: company ? theme.colors.panel2 : theme.colors[keys.hi],
        overflow: "hidden",
      }}
    >
      {!company ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            end: 0,
            width: "55%",
            backgroundColor: theme.colors[keys.deep],
            opacity: 0.85,
          }}
        />
      ) : null}
      {coverUrl ? (
        <Image
          source={{ uri: coverUrl }}
          style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0 }}
          contentFit="cover"
        />
      ) : null}
    </View>
  );
}

export type StoreLogoProps = {
  initials: string;
  logoUrl?: string | null;
  tint?: string | null;
  company?: boolean;
  size?: number;
  overlap?: number;
};

export function StoreLogo({
  initials,
  logoUrl,
  tint,
  company = false,
  size = 50,
  overlap = 34,
}: StoreLogoProps) {
  const theme = useTheme();
  const keys = tintColors(tint);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        marginTop: -overlap,
        marginStart: 10,
        borderRadius: theme.radii.tile + 2,
        backgroundColor: company ? theme.colors.panel2 : theme.colors[keys.deep],
        borderWidth: 3,
        borderColor: theme.colors.panel,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {logoUrl ? (
        <Image
          source={{ uri: logoUrl }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
        />
      ) : company ? (
        <Icon name="van" size={18} strokeWidth={2.2} />
      ) : (
        <Text face="display" weight={700} size={15} style={{ color: theme.colors.onPhoto }}>
          {initials}
        </Text>
      )}
    </View>
  );
}
